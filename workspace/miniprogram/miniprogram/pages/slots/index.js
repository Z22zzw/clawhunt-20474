const api = require("../../utils/api.js");

Page({
  data: {
    isNarrow: false,
    drawerOpen: false,
    loading: false,
    errorMessage: "",
    category: "plumbing",
    date: "",
    slots: [],
  },
  async onLoad(options = {}) {
    this.setData({
      category: options.category || "plumbing",
      date: options.date || "",
    });
    await this.loadSlots();
  },
  async loadSlots() {
    this.setData({ loading: true, errorMessage: "" });
    try {
      const res = await api.listSlots({ category: this.data.category, date: this.data.date });
      this.setData({ slots: res.items || [], loading: false });
    } catch (err) {
      this.setData({ loading: false, errorMessage: err.message || "时段加载失败" });
    }
  },
});
