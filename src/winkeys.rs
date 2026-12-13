//! Browser shortcuts that no web page can take over, caught before the page sees them.
//!
//! Chrome handles new tab, close tab, next and previous tab and the like in the browser itself,
//! ahead of the page, so they work at once, from inside an iframe, and while a page is still
//! loading. Orbit used to depend on a script inside each page for them, which missed keys whenever
//! focus had not caught up with a tab switch or sat in a frame. On Windows the web view reports
//! every key to the host first (`AcceleratorKeyPressed`); this module answers the reserved ones
//! there and marks them handled so the page never sees them. The script in `inject.js` stays as a
//! fallback for anything this does not catch.
//!
//! The list matches the commands Chromium refuses to hand to pages (`IsReservedCommandOrKey` in
//! `browser_command_controller.cc`): new/close tab, new/close window, reopen tab, next/previous
//! tab and the private window.

/// Windows virtual-key codes used here.
const VK_TAB: u32 = 0x09;
const VK_PRIOR: u32 = 0x21; // Page Up
const VK_NEXT: u32 = 0x22; // Page Down
const VK_F4: u32 = 0x73;

/// The browser command for a reserved key combination, or `None` if the page may have it.
/// `vk` is the virtual-key code (letters are their upper-case ASCII value).
pub fn reserved(vk: u32, ctrl: bool, shift: bool, alt: bool) -> Option<&'static str> {
    if !ctrl || alt {
        return None;
    }
    let letter = |c: char| vk == c as u32;
    if !shift {
        if letter('T') {
            Some("newtab")
        } else if letter('N') {
            Some("newwindow")
        } else if letter('W') || vk == VK_F4 {
            Some("closetab")
        } else if vk == VK_TAB || vk == VK_NEXT {
            Some("next_tab")
        } else if vk == VK_PRIOR {
            Some("prev_tab")
        } else {
            None
        }
    } else if letter('T') {
        Some("reopen_tab")
    } else if letter('N') {
        Some("private")
    } else if letter('W') {
        Some("closewindow")
    } else if vk == VK_TAB {
        Some("prev_tab")
    } else {
        None
    }
}

/// Holding a key repeats it. Tab switching and closing may repeat (as in Chrome); opening windows
/// may not, or a held key would flood the screen.
pub fn may_repeat(cmd: &str) -> bool {
    !matches!(cmd, "newwindow" | "private" | "closewindow")
}

#[cfg(windows)]
mod native {
    use super::{may_repeat, reserved};
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_KEY_EVENT_KIND, COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN, COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN,
        COREWEBVIEW2_PHYSICAL_KEY_STATUS,
    };
    use webview2_com::AcceleratorKeyPressedEventHandler;
    use wry::{WebView, WebViewExtWindows};

    #[link(name = "user32")]
    extern "system" {
        fn GetKeyState(vk: i32) -> i16;
    }

    fn down(vk: i32) -> bool {
        // The high bit is set while the key is held.
        unsafe { GetKeyState(vk) < 0 }
    }

    /// Starts watching a web view's keys. `send` is called, on the main thread, with the command.
    pub fn attach(view: &WebView, send: impl Fn(&'static str) + 'static) {
        let handler = AcceleratorKeyPressedEventHandler::create(Box::new(move |_, args| {
            let Some(args) = args else { return Ok(()) };
            unsafe {
                let mut kind = COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN;
                args.KeyEventKind(&mut kind as *mut COREWEBVIEW2_KEY_EVENT_KIND)?;
                if kind != COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN && kind != COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN {
                    return Ok(());
                }
                let mut vk = 0u32;
                args.VirtualKey(&mut vk)?;
                // 0x11 Ctrl, 0x10 Shift, 0x12 Alt.
                let Some(cmd) = reserved(vk, down(0x11), down(0x10), down(0x12)) else { return Ok(()) };
                let mut st = COREWEBVIEW2_PHYSICAL_KEY_STATUS::default();
                args.PhysicalKeyStatus(&mut st as *mut COREWEBVIEW2_PHYSICAL_KEY_STATUS)?;
                // Swallow the key either way, so a repeat that is not allowed does not reach the page.
                args.SetHandled(true)?;
                if !st.WasKeyDown.as_bool() || may_repeat(cmd) {
                    send(cmd);
                }
            }
            Ok(())
        }));
        let mut token = 0i64;
        unsafe {
            let _ = view.controller().add_AcceleratorKeyPressed(&handler, &mut token);
        }
    }
}

#[cfg(windows)]
pub use native::attach;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reserved_keys() {
        assert_eq!(reserved('T' as u32, true, false, false), Some("newtab"));
        assert_eq!(reserved('W' as u32, true, false, false), Some("closetab"));
        assert_eq!(reserved(VK_F4, true, false, false), Some("closetab"));
        assert_eq!(reserved(VK_TAB, true, false, false), Some("next_tab"));
        assert_eq!(reserved(VK_NEXT, true, false, false), Some("next_tab"));
        assert_eq!(reserved(VK_PRIOR, true, false, false), Some("prev_tab"));
        assert_eq!(reserved(VK_TAB, true, true, false), Some("prev_tab"));
        assert_eq!(reserved('T' as u32, true, true, false), Some("reopen_tab"));
        assert_eq!(reserved('N' as u32, true, true, false), Some("private"));
        assert_eq!(reserved('N' as u32, true, false, false), Some("newwindow"));
        assert_eq!(reserved('W' as u32, true, true, false), Some("closewindow"));
    }

    #[test]
    fn everything_else_is_the_page_s() {
        // No Ctrl, or Alt held (AltGr counts as Ctrl+Alt), or a key that is not reserved.
        assert_eq!(reserved('T' as u32, false, false, false), None);
        assert_eq!(reserved('T' as u32, true, false, true), None);
        assert_eq!(reserved('R' as u32, true, false, false), None);
        assert_eq!(reserved('F' as u32, true, false, false), None);
        assert_eq!(reserved('1' as u32, true, false, false), None);
        assert_eq!(reserved(VK_PRIOR, true, true, false), None);
    }

    #[test]
    fn repeats() {
        assert!(may_repeat("next_tab") && may_repeat("closetab") && !may_repeat("newwindow") && !may_repeat("private"));
    }
}
