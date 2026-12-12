/** Coordinate competing reads so only the newest request can publish results. */
export function createLatestRequest() {
  let activeController = null;
  return {
    begin() {
      activeController?.abort();
      activeController = new AbortController();
      return activeController;
    },
    isCurrent(controller) {
      return activeController === controller;
    },
    abort() {
      activeController?.abort();
      activeController = null;
    },
  };
}
