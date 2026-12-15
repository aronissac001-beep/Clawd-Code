// ICE servers for WebRTC, in one place.
//
// STUN lets most home Wi-Fi peers find each other. Phones on cellular data are often
// behind carrier-grade NAT where direct connections fail; those need a TURN relay.
// There is no free, reliable public TURN server, so add your own credentials below
// (for example from a free tier of Metered, Twilio or Cloudflare Calls, or your own
// coturn). See README.md, "TURN credentials".
export const ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },

  // ---- TURN slot: uncomment and fill in to relay through a TURN server. ----
  // {
  //   urls: ['turn:YOUR-TURN-HOST:3478', 'turns:YOUR-TURN-HOST:5349'],
  //   username: 'YOUR-USERNAME',
  //   credential: 'YOUR-PASSWORD',
  // },
];

// Optional: TURN from build-time env (e.g. GitHub Actions secrets), so you don't have
// to edit this file. Note that anything shipped to a static site is public.
const env = import.meta.env;
if (env.VITE_TURN_URL) {
  ICE_SERVERS.push({
    urls: String(env.VITE_TURN_URL).split(',').map((u: string) => u.trim()),
    username: env.VITE_TURN_USERNAME,
    credential: env.VITE_TURN_CREDENTIAL,
  });
}

/** App id for the signalling namespace. Bump when the wire protocol changes. */
export const APP_ID = 'rentopia-p2p-v1';
