const api = require("../../utils/api.js");

Page({
  data: {
    isNarrow: false,
    drawerOpen: false,
    loading: false,
    errorMessage: "",
    toastMessage: "",
    orders: [],
  },
  async onLoad() {
    await this.loadOrders();
  },
  async loadOrders() {
    this.setData({ loading: true, errorMessage: "" });
    try {
      const res = await api.listOrders();
      this.setData({ orders: res.items || [], loading: false });
    } catch (err) {
      this.setData({ loading: false, errorMessage: err.message || "工单加载失败" });
    }
  },
  async onCancelOrder(e) {
    const id = e.currentTarget.dataset.id;
    try {
      const res = await api.cancelOrder(id);
      this.setData({ toastMessage: res.message || "工单已取消", errorMessage: "" });
      await this.loadOrders();
      return { ok: true, order: res.order };
    } catch (err) {
      this.setData({ errorMessage: err.message || "取消失败" });
      return { ok: false, error: err };
    }
  },
});
