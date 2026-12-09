export type ConnectionState = {
  isConnected: boolean | null;
  isInternetReachable: boolean | null;
};

// Reachability can be unknown while the device checks it. Unknown is not a
// confirmed outage; Wi-Fi connected without internet is offline.
export function isNetworkOnline(state: ConnectionState): boolean {
  return state.isConnected !== false && state.isInternetReachable !== false;
}
