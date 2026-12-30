// The race server. This is the only place to change: the page connects here and
// its security policy (connect-src) allows exactly this address.
//
// Today's server speaks protocol 1: rooms and races with the first rules. The
// server in web/rover-server speaks both, so its address can simply stand here.
export const SERVER = 'wss://mp.leonida-drive.io/rally/ws'
