// Sets the saved language before the first paint, so the opening message is in it.
try { document.documentElement.lang = localStorage.getItem('mana-lang') || 'en'; } catch (e) { /* storage is blocked */ }
