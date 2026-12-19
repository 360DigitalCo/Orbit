// The keyboard shortcuts Orbit shares with Chrome. This one function is used by the toolbar,
// by web pages (through inject.js) and by Orbit's own pages, so they all agree.
// It returns the name of a browser command, or null when the key is not a browser shortcut.
function orbitKeyCmd(e) {
  var mod = e.ctrlKey || e.metaKey, s = e.shiftKey, a = e.altKey;
  var k = String(e.key || '').toLowerCase();
  if (mod && !a) {
    if (!s) {
      switch (k) {
        case 't': return 'newtab';
        case 'n': return 'newwindow';
        case 'w': case 'f4': return 'closetab';
        case 'e': case 'l': case 'k': return 'focus_addr';
        case 'r': case 'f5': return 'reload';
        case 'd': return 'bookmark';
        case 'h': return 'history';
        case 'j': return 'downloads';
        case 'u': return 'view_source';
        case 'p': return 'print';
        case 'f': return 'find';
        case 's': return 'save_page';
        case 'o': return 'unsupported';
        case ',': return 'settings';
        case '0': return 'zoom_reset';
        case '+': case '=': return 'zoom_in';
        case '-': case '_': return 'zoom_out';
        case 'tab': case 'pagedown': return 'next_tab';
        case 'pageup': return 'prev_tab';
        case '9': return 'last_tab';
      }
      if (k.length === 1 && k >= '1' && k <= '8') return 'tab_' + k;
    } else {
      switch (k) {
        case 't': return 'reopen_tab';
        case 'n': return 'private';
        case 'w': return 'closewindow';
        case 'r': return 'hard_reload';
        case 'b': return 'bookmarks_bar';
        case 'o': return 'bookmarks';
        case 'd': return 'bookmark_all';
        case 'delete': return 'clear_data';
        case 'tab': return 'prev_tab';
        case 'pageup': return 'tab_left';
        case 'pagedown': return 'tab_right';
        case 's': return 'split';
        case 'x': return 'screenshot';
        case 'a': return 'palette';
        case '+': return 'zoom_in';
        case '_': return 'zoom_out';
      }
    }
  } else if (mod && a && !s) {
    switch (k) {
      case 'r': return 'reader';
      case 'd': return 'dark';
      case 'k': return 'palette';
    }
  } else if (a && !mod) {
    switch (k) {
      case 'arrowleft': return 'back';
      case 'arrowright': return 'forward';
      case 'home': return 'home';
      case 'd': return 'focus_addr';
    }
  } else if (!mod && !a && !s) {
    switch (k) {
      case 'f5': return 'reload';
      case 'f6': return 'focus_addr';
      case 'f11': return 'fullscreen';
    }
  } else if (!mod && !a && s && k === 'f5') {
    return 'hard_reload';
  } else if (!mod && !a && s && k === 'escape') {
    return 'tasks';
  }
  return null;
}
