// The code of a friend, kept from the link they sent until the account is made.
const KEY = 'shaan-friend';
export const friendCode = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
export const keepFriend = (code: string) => { try { if (code) localStorage.setItem(KEY, code); else localStorage.removeItem(KEY); } catch { /* then they type it */ } };
