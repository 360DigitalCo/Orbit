//! Experiment: can Orbit's window host Servo? This opens one window and shows one page with the
//! Servo engine. There is no toolbar, no tabs and no keyboard yet; the page can only be scrolled
//! once input is wired up (see docs/SERVO.md, milestone 1).
//!
//! It was written against Servo's published API (0.1/0.2) without being compiled, so the first
//! build may need small fixes. Each place that depends on a guess is marked `API:`.
//!
//! Run:  cargo run --release -- https://example.com

use std::{cell::Cell, num::NonZeroU32, rc::Rc, sync::Arc};

use servo::{
    webrender_api::units::{DeviceIntRect, DeviceIntSize},
    EventLoopWaker, RenderingContext, ServoBuilder, SoftwareRenderingContext, WebView,
    WebViewBuilder, WebViewDelegate,
};
use url::Url;
use winit::{
    application::ApplicationHandler,
    dpi::PhysicalSize,
    event::WindowEvent,
    event_loop::{ActiveEventLoop, ControlFlow, EventLoop, EventLoopProxy},
    window::{Window, WindowId},
};

/// Servo calls this from any thread when it has work; it wakes the window's event loop.
#[derive(Clone)]
struct Waker(EventLoopProxy<()>);

impl EventLoopWaker for Waker {
    fn clone_box(&self) -> Box<dyn EventLoopWaker> {
        Box::new(self.clone())
    }
    fn wake(&self) {
        let _ = self.0.send_event(());
    }
}

/// What Servo tells the window about the page.
struct Delegate {
    window: Arc<Window>,
    frame_ready: Rc<Cell<bool>>,
}

impl WebViewDelegate for Delegate {
    fn notify_new_frame_ready(&self, _webview: WebView) {
        self.frame_ready.set(true);
        self.window.request_redraw();
    }
    fn notify_page_title_changed(&self, _webview: WebView, title: Option<String>) {
        let t = title.unwrap_or_default();
        self.window.set_title(&if t.is_empty() {
            "Orbit (Servo experiment)".to_string()
        } else {
            format!("{t} - Orbit (Servo experiment)")
        });
    }
}

struct Running {
    window: Arc<Window>,
    servo: servo::Servo,
    webview: WebView,
    context: Rc<SoftwareRenderingContext>,
    surface: softbuffer::Surface<Arc<Window>, Arc<Window>>,
    frame_ready: Rc<Cell<bool>>,
}

struct App {
    proxy: EventLoopProxy<()>,
    start_url: Url,
    run: Option<Running>,
}

impl ApplicationHandler<()> for App {
    fn resumed(&mut self, el: &ActiveEventLoop) {
        if self.run.is_some() {
            return;
        }
        let window = Arc::new(
            el.create_window(
                Window::default_attributes()
                    .with_title("Orbit (Servo experiment)")
                    .with_inner_size(PhysicalSize::new(1280u32, 820u32)),
            )
            .expect("could not create the window"),
        );
        let size = window.inner_size();

        // API: SoftwareRenderingContext::new(PhysicalSize<u32>) -> Result<_, _>
        let context = Rc::new(
            SoftwareRenderingContext::new(size).expect("could not create the render surface"),
        );
        context.make_current().ok();

        // API: ServoBuilder::default().event_loop_waker(..).build(); one Servo per process.
        let servo = ServoBuilder::default()
            .event_loop_waker(Box::new(Waker(self.proxy.clone())))
            .build();

        let frame_ready = Rc::new(Cell::new(false));
        // API: WebViewBuilder::new(&Servo, Rc<dyn RenderingContext>)
        let webview = WebViewBuilder::new(&servo, context.clone())
            .delegate(Rc::new(Delegate {
                window: window.clone(),
                frame_ready: frame_ready.clone(),
            }))
            .url(self.start_url.clone())
            .build();

        let sb_ctx = softbuffer::Context::new(window.clone()).expect("no display");
        let surface = softbuffer::Surface::new(&sb_ctx, window.clone()).expect("no surface");

        self.run = Some(Running { window, servo, webview, context, surface, frame_ready });
    }

    fn user_event(&mut self, _el: &ActiveEventLoop, _: ()) {
        if let Some(r) = &self.run {
            r.servo.spin_event_loop();
        }
    }

    fn window_event(&mut self, el: &ActiveEventLoop, _id: WindowId, ev: WindowEvent) {
        let Some(r) = &mut self.run else { return };
        match ev {
            WindowEvent::CloseRequested => el.exit(),
            WindowEvent::Resized(size) => {
                if size.width > 0 && size.height > 0 {
                    r.webview.resize(size);
                    r.window.request_redraw();
                }
            }
            WindowEvent::RedrawRequested => {
                let size = r.window.inner_size();
                let (Some(w), Some(h)) = (NonZeroU32::new(size.width), NonZeroU32::new(size.height))
                else {
                    return;
                };
                r.servo.spin_event_loop();
                r.webview.paint();
                // API: RenderingContext::read_to_image(DeviceIntRect) -> Option<RgbaImage>
                let rect = DeviceIntRect::from_size(DeviceIntSize::new(
                    size.width as i32,
                    size.height as i32,
                ));
                let Some(img) = r.context.read_to_image(rect) else { return };
                if r.surface.resize(w, h).is_err() {
                    return;
                }
                if let Ok(mut buf) = r.surface.buffer_mut() {
                    let (iw, ih) = (img.width() as usize, img.height() as usize);
                    let stride = size.width as usize;
                    for y in 0..(size.height as usize).min(ih) {
                        for x in 0..stride.min(iw) {
                            let p = img.get_pixel(x as u32, y as u32).0;
                            buf[y * stride + x] =
                                ((p[0] as u32) << 16) | ((p[1] as u32) << 8) | p[2] as u32;
                        }
                    }
                    let _ = buf.present();
                }
                r.frame_ready.set(false);
            }
            _ => {}
        }
    }
}

fn main() {
    let arg = std::env::args().nth(1).unwrap_or_else(|| "https://example.com".into());
    let start_url = Url::parse(&arg)
        .or_else(|_| Url::parse(&format!("https://{arg}")))
        .expect("not an address");
    let el = EventLoop::<()>::with_user_event().build().expect("no event loop");
    el.set_control_flow(ControlFlow::Wait);
    let mut app = App { proxy: el.create_proxy(), start_url, run: None };
    el.run_app(&mut app).expect("event loop failed");
}
