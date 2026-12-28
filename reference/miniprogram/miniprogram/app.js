const { resolveServiceBaseUrl } = require("./config/env.js");

App({
  globalData: {
    serviceBaseUrl: resolveServiceBaseUrl(),
    libVersion: "3.3.5",
    reducedMotion: false,
    activeGroup: "new-repair",
    selectedAddressId: "addr_101",
  },
  onLaunch(options) {
    if (options && typeof options.reducedMotion === "boolean") {
      this.globalData.reducedMotion = options.reducedMotion;
    }
    this.globalData.serviceBaseUrl = resolveServiceBaseUrl();
  },
});
