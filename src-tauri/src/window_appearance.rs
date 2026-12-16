//! How a window is built, and what draws its ground.
//!
//! AppKit draws it. That is worth stating, because it did not use to: the windows
//! were built `transparent(true)` with a `Sidebar` vibrancy material behind them,
//! which on macOS means the private-API path — the webview stops drawing its own
//! background and an `NSVisualEffectView` sits underneath.
//!
//! Two things were wrong with that. The material was never visible, because
//! `body` paints an opaque `bg-base-100` across the whole window and nothing ever
//! showed through. And that compositing path is the leading suspect for the blank
//! window recorded in
//! `.loopx/issues/issue-llm-wiki-background-white-screen-20260624T095432.md`: a
//! window still on screen at alpha 1, a live process and event loop, no WebContent
//! termination in any log, and content painting pure white. That is a layer that
//! stopped being redrawn rather than a page that died — and a window with no
//! ground of its own has nothing to show while it is not being redrawn.
//!
//! So the ground is now AppKit's `windowBackgroundColor`, which follows the light
//! or dark appearance the application already sets through `setTheme`. The reload
//! recovery in `lib.rs` stays where it is: this is the fix being tried, not a
//! proven one, and taking the net down at the same time would be the wrong order.
//!
//! Nothing here needs a test to hold it: `macos-private-api` is off in
//! `Cargo.toml` and `macOSPrivateApi` is gone from `tauri.conf.json`, which means
//! `transparent` is not a method that exists on the builder. Putting it back is
//! three deliberate edits with a compile error in the middle.

use tauri::{AppHandle, TitleBarStyle, WebviewWindow, WebviewWindowBuilder, Wry};

pub fn workspace_title_bar_style() -> TitleBarStyle {
    macos_title_bar_style()
}

pub fn document_title_bar_style() -> TitleBarStyle {
    macos_title_bar_style()
}

pub fn document_error_title_bar_style() -> TitleBarStyle {
    macos_title_bar_style()
}

pub fn workspace_hidden_title() -> bool {
    macos_hidden_title()
}

pub fn document_hidden_title() -> bool {
    macos_hidden_title()
}

pub fn document_error_hidden_title() -> bool {
    macos_hidden_title()
}

pub fn configure_workspace_window<'a>(
    builder: WebviewWindowBuilder<'a, Wry, AppHandle>,
) -> WebviewWindowBuilder<'a, Wry, AppHandle> {
    configure_macos_window(
        builder,
        workspace_title_bar_style(),
        workspace_hidden_title(),
    )
}

pub fn configure_document_window<'a>(
    builder: WebviewWindowBuilder<'a, Wry, AppHandle>,
) -> WebviewWindowBuilder<'a, Wry, AppHandle> {
    configure_macos_window(builder, document_title_bar_style(), document_hidden_title())
}

pub fn configure_document_error_window<'a>(
    builder: WebviewWindowBuilder<'a, Wry, AppHandle>,
) -> WebviewWindowBuilder<'a, Wry, AppHandle> {
    configure_macos_window(
        builder,
        document_error_title_bar_style(),
        document_error_hidden_title(),
    )
}

fn macos_title_bar_style() -> TitleBarStyle {
    #[cfg(target_os = "macos")]
    {
        TitleBarStyle::Overlay
    }
    #[cfg(not(target_os = "macos"))]
    {
        TitleBarStyle::Visible
    }
}

fn macos_hidden_title() -> bool {
    cfg!(target_os = "macos")
}

#[cfg(target_os = "macos")]
fn configure_macos_window<'a>(
    builder: WebviewWindowBuilder<'a, Wry, AppHandle>,
    title_bar_style: TitleBarStyle,
    hidden_title: bool,
) -> WebviewWindowBuilder<'a, Wry, AppHandle> {
    // Overlay title bar and hidden title are ordinary `NSWindow` properties —
    // `titlebarAppearsTransparent` and `fullSizeContentView` — and want nothing
    // from the private API. The content still runs under the traffic lights.
    builder
        .title_bar_style(title_bar_style)
        .hidden_title(hidden_title)
        .on_page_load(|window, payload| {
            if payload.event() == tauri::webview::PageLoadEvent::Finished {
                traffic_lights::sync_inset(&window);
            }
        })
}

#[cfg(not(target_os = "macos"))]
fn configure_macos_window<'a>(
    builder: WebviewWindowBuilder<'a, Wry, AppHandle>,
    _title_bar_style: TitleBarStyle,
    _hidden_title: bool,
) -> WebviewWindowBuilder<'a, Wry, AppHandle> {
    builder
}

pub fn install_traffic_lights(_window: &WebviewWindow) {
    #[cfg(target_os = "macos")]
    traffic_lights::install(_window);
}

#[cfg(target_os = "macos")]
mod traffic_lights {
    use std::cell::{Cell, RefCell};
    use std::collections::HashMap;
    use std::ptr::NonNull;
    use std::rc::Rc;

    use block2::RcBlock;
    use objc2::rc::Retained;
    use objc2::runtime::{NSObjectProtocol, ProtocolObject};
    use objc2_app_kit::{
        NSView, NSWindow, NSWindowButton, NSWindowDidEndLiveResizeNotification,
        NSWindowDidExitFullScreenNotification, NSWindowDidResizeNotification, NSWindowStyleMask,
        NSWindowWillEnterFullScreenNotification, NSWindowWillExitFullScreenNotification,
    };
    use objc2_foundation::{NSNotification, NSNotificationCenter, NSPoint};
    use tauri::{WebviewWindow, WindowEvent};

    const TOOLBAR_TOP: f64 = 6.0;
    const TOOLBAR_HEIGHT: f64 = 40.0;
    const BUTTON_LEFT: f64 = 20.0;
    const CONTENT_GAP: f64 = 12.0;

    thread_local! {
        // AppKit state and observer tokens live on the main thread, keyed by window label.
        static WINDOWS: RefCell<HashMap<String, Rc<TrafficLights>>> = RefCell::new(HashMap::new());
    }

    #[derive(Clone, Copy)]
    enum Change {
        Resize,
        WillEnter,
        WillExit,
        DidExit,
    }

    #[derive(Clone, Copy)]
    struct NativeLayout {
        container_height: f64,
        container_top_offset: f64,
        button_origins: [NSPoint; 3],
    }

    struct TrafficLights {
        window: Retained<NSWindow>,
        native: Cell<Option<NativeLayout>>,
        fullscreen: Cell<bool>,
        hidden_on_exit: Cell<Option<Retained<NSView>>>,
        inset: Cell<Option<f64>>,
        observers: RefCell<Vec<Retained<ProtocolObject<dyn NSObjectProtocol>>>>,
    }

    pub(super) fn install(window: &WebviewWindow) {
        let webview = window.clone();
        if let Err(error) = window.run_on_main_thread(move || {
            let ns_window = match webview.ns_window() {
                Ok(handle) => {
                    // SAFETY: Tauri supplies the live NSWindow for this webview. The
                    // retain keeps it alive until the main-thread observers are removed.
                    let Some(window) = (unsafe { Retained::retain(handle.cast::<NSWindow>()) })
                    else {
                        log::warn!("received null NSWindow handle for traffic lights");
                        return;
                    };
                    window
                }
                Err(error) => {
                    log::warn!("could not get NSWindow for traffic lights: {error}");
                    return;
                }
            };
            let lights = Rc::new(TrafficLights {
                native: Cell::new(None),
                fullscreen: Cell::new(
                    ns_window
                        .styleMask()
                        .contains(NSWindowStyleMask::FullScreen),
                ),
                window: ns_window,
                hidden_on_exit: Cell::new(None),
                inset: Cell::new(None),
                observers: RefCell::new(Vec::new()),
            });

            // SAFETY: These are AppKit's exported NSString notification names.
            let notifications = unsafe {
                [
                    (NSWindowDidResizeNotification, Change::Resize),
                    (NSWindowDidEndLiveResizeNotification, Change::Resize),
                    (NSWindowWillEnterFullScreenNotification, Change::WillEnter),
                    (NSWindowWillExitFullScreenNotification, Change::WillExit),
                    (NSWindowDidExitFullScreenNotification, Change::DidExit),
                ]
            };
            let center = NSNotificationCenter::defaultCenter();
            for (name, change) in notifications {
                let weak = Rc::downgrade(&lights);
                let window = webview.clone();
                let block = RcBlock::new(move |_: NonNull<NSNotification>| {
                    if let Some(lights) = weak.upgrade() {
                        lights.update(&window, change);
                    }
                });
                // SAFETY: The sender is a live NSWindow. Its AppKit notifications
                // run synchronously on the main thread with no delivery queue.
                let observer = unsafe {
                    center.addObserverForName_object_queue_usingBlock(
                        Some(name),
                        Some(&*lights.window),
                        None,
                        &block,
                    )
                };
                lights.observers.borrow_mut().push(observer);
            }

            let label = webview.label().to_owned();
            WINDOWS.with(|windows| {
                windows
                    .borrow_mut()
                    .insert(label.clone(), Rc::clone(&lights))
            });
            let event_webview = webview.clone();
            webview.on_window_event(move |event| match event {
                WindowEvent::Destroyed => {
                    WINDOWS.with(|windows| windows.borrow_mut().remove(&label));
                }
                WindowEvent::ThemeChanged(_) | WindowEvent::ScaleFactorChanged { .. } => {
                    let target_label = label.clone();
                    let target_webview = event_webview.clone();
                    let _ = event_webview.run_on_main_thread(move || {
                        let lights = WINDOWS
                            .with(|windows| windows.borrow().get(&target_label).cloned());
                        if let Some(lights) = lights {
                            lights.update(&target_webview, Change::Resize);
                        }
                    });
                }
                _ => {}
            });
            lights.update(&webview, Change::Resize);
        }) {
            log::warn!("could not install traffic lights: {error}");
        }
    }

    pub(super) fn sync_inset(window: &WebviewWindow) {
        let webview = window.clone();
        if let Err(error) = window.run_on_main_thread(move || {
            let inset = WINDOWS.with(|windows| {
                windows
                    .borrow()
                    .get(webview.label())
                    .and_then(|lights| lights.inset.get())
            });
            if let Some(inset) = inset {
                write_inset(&webview, inset);
            }
        }) {
            log::debug!("could not sync traffic light inset: {error}");
        }
    }

    fn write_inset(window: &WebviewWindow, inset: f64) {
        if let Err(error) = window.eval(format!(
            "document.documentElement?.style.setProperty('--mdx-traffic-light-inset', '{inset}px')"
        )) {
            log::debug!("could not write traffic light inset: {error}");
        }
    }

    impl TrafficLights {
        fn update(&self, webview: &WebviewWindow, change: Change) {
            let inset = match change {
                Change::WillEnter => {
                    self.fullscreen.set(true);
                    if let Some(container) = self.hidden_on_exit.take() {
                        container.setHidden(false);
                    }
                    self.layout(true);
                    Some(0.0)
                }
                Change::WillExit => {
                    // AppKit lays out the title bar during the animation. Keep
                    // the container hidden until DidExit, but restore windowed
                    // clearance now so the webview top bar moves before the
                    // native traffic lights reappear.
                    self.fullscreen.set(false);
                    // SAFETY: AppKit's standard window button and its parent are
                    // NSViews in this window's main-thread view hierarchy.
                    let container = unsafe {
                        self.window
                            .standardWindowButton(NSWindowButton::CloseButton)
                            .and_then(|button| button.superview())
                            .and_then(|view| view.superview())
                    };
                    if let Some(container) = container {
                        container.setHidden(true);
                        self.hidden_on_exit.set(Some(container));
                    }
                    self.layout(false)
                }
                Change::DidExit => {
                    self.fullscreen.set(false);
                    let inset = self.layout(false);
                    if let Some(container) = self.hidden_on_exit.take() {
                        container.setHidden(false);
                    }
                    inset
                }
                Change::Resize if self.fullscreen.get() => Some(0.0),
                Change::Resize => self.layout(false),
            };
            if let Some(inset) = inset {
                if self.inset.replace(Some(inset)) != Some(inset) {
                    write_inset(webview, inset);
                }
            }
        }

        fn layout(&self, restore: bool) -> Option<f64> {
            let window = &self.window;
            let buttons = [
                window.standardWindowButton(NSWindowButton::CloseButton)?,
                window.standardWindowButton(NSWindowButton::MiniaturizeButton)?,
                window.standardWindowButton(NSWindowButton::ZoomButton)?,
            ];
            // SAFETY: These views belong to the live NSWindow and are accessed
            // only on the main thread. `superview` retains the returned NSView.
            let (button_parent, container, container_parent) = unsafe {
                let button_parent = buttons[0].superview()?;
                let container = button_parent.superview()?;
                let container_parent = container.superview()?;
                (button_parent, container, container_parent)
            };
            let window_top = window.frame().size.height;
            let current_frame = container.frame();
            let mut frame = container_parent.convertRect_toView(current_frame, None);

            let origins = if restore {
                let native = self.native.take()?;
                frame.size.height = native.container_height;
                frame.origin.y = window_top - native.container_top_offset - frame.size.height;
                native.button_origins
            } else {
                let native = self.native.get().unwrap_or_else(|| {
                    let native = NativeLayout {
                        container_height: frame.size.height,
                        container_top_offset: window_top - frame.origin.y - frame.size.height,
                        button_origins: buttons.each_ref().map(|button| button.frame().origin),
                    };
                    self.native.set(Some(native));
                    native
                });
                frame.size.height = TOOLBAR_TOP + TOOLBAR_HEIGHT;
                frame.origin.y = window_top - frame.size.height;
                native.button_origins
            };
            let frame = container_parent.convertRect_fromView(frame, None);
            if current_frame != frame {
                container.setFrame(frame);
            }

            for (button, origin) in buttons.iter().zip(origins) {
                let frame = button.frame();
                let origin = if restore {
                    origin
                } else {
                    let window_frame = button_parent.convertRect_toView(frame, None);
                    let x = BUTTON_LEFT + origin.x - origins[0].x;
                    let center_y = window_top - TOOLBAR_TOP - TOOLBAR_HEIGHT / 2.0;
                    let mut target = window_frame;
                    target.origin = NSPoint::new(x, center_y - target.size.height / 2.0);
                    button_parent.convertRect_fromView(target, None).origin
                };
                if frame.origin != origin {
                    button.setFrameOrigin(origin);
                }
            }

            let zoom = button_parent.convertRect_toView(buttons[2].frame(), None);
            Some(zoom.origin.x + zoom.size.width + CONTENT_GAP)
        }
    }

    impl Drop for TrafficLights {
        fn drop(&mut self) {
            let center = NSNotificationCenter::defaultCenter();
            for observer in self.observers.get_mut() {
                // SAFETY: Every token was registered with this notification center
                // and is still retained. Destruction occurs on the AppKit thread.
                unsafe { center.removeObserver((**observer).as_ref()) };
            }
        }
    }
}
