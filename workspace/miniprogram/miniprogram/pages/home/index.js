const api = require("../../utils/api.js");

Page({
  data: {
    activeGroup: "new-repair",
    isNarrow: false,
    drawerOpen: false,
    reducedMotion: false,
    loading: false,
    submitting: false,
    submitDisabled: false,
    errorMessage: "",
    toastMessage: "",
    addresses: [],
    selectedAddressId: "",
    categories: [
      { id: "plumbing", label: "水电维修" },
      { id: "ac", label: "空调清洗" },
      { id: "lock", label: "门锁检修" },
      { id: "appliance", label: "家电排查" },
    ],
    selectedCategory: "plumbing",
    slots: [],
    selectedSlotId: "",
    issueText: "",
    orders: [],
    cancelConfirmOrderId: "",
    lastCreatedOrder: null,
  },

  async onLoad(options = {}) {
    const app = typeof getApp === "function" ? getApp() : null;
    const isNarrow = Boolean(options.viewportWidth && Number(options.viewportWidth) < 768);
    this.setData({
      isNarrow,
      reducedMotion: Boolean(app && app.globalData && app.globalData.reducedMotion),
    });
    await this.loadInitialData();
  },

  recomputeSubmitDisabled() {
    const availableSlots = this.data.slots.filter((s) => s.available);
    const disabled =
      this.data.submitting ||
      this.data.loading ||
      availableSlots.length === 0 ||
      !this.data.selectedAddressId ||
      !this.data.selectedSlotId;
    this.setData({ submitDisabled: disabled });
  },

  async loadInitialData() {
    this.setData({ loading: true, errorMessage: "" });
    this.recomputeSubmitDisabled();
    try {
      const [addrRes, slotRes, orderRes] = await Promise.all([
        api.listAddresses(),
        api.listSlots({ category: this.data.selectedCategory }),
        api.listOrders(),
      ]);
      const addresses = addrRes.items || [];
      const slots = slotRes.items || [];
      const firstAvailable = slots.find((s) => s.available);
      this.setData({
        addresses,
        selectedAddressId: this.data.selectedAddressId || (addresses[0] ? addresses[0].id : ""),
        slots,
        selectedSlotId: firstAvailable ? firstAvailable.id : "",
        orders: orderRes.items || [],
        loading: false,
        errorMessage: "",
      });
    } catch (err) {
      this.setData({
        loading: false,
        errorMessage: err.message || "加载数据失败，请检查网络后重试",
      });
    }
    this.recomputeSubmitDisabled();
  },

  async onRetry() {
    await this.loadInitialData();
  },

  onToggleDrawer(e) {
    const open = e && e.detail ? Boolean(e.detail.open) : !this.data.drawerOpen;
    this.setData({ drawerOpen: open });
  },

  async onNavSelect(e) {
    const group = e && e.detail ? e.detail.group : "new-repair";
    this.setData({ activeGroup: group, errorMessage: "" });
    if (group === "my-orders") {
      await this.refreshOrders();
    }
  },

  onSelectAddress(e) {
    const id = e.currentTarget.dataset.id;
    this.setData({ selectedAddressId: id });
    this.recomputeSubmitDisabled();
  },

  async onSelectCategory(e) {
    const category = e.currentTarget.dataset.category;
    this.setData({ selectedCategory: category, loading: true, errorMessage: "" });
    this.recomputeSubmitDisabled();
    try {
      const slotRes = await api.listSlots({ category });
      const slots = slotRes.items || [];
      const firstAvailable = slots.find((s) => s.available);
      this.setData({
        slots,
        selectedSlotId: firstAvailable ? firstAvailable.id : "",
        loading: false,
      });
    } catch (err) {
      this.setData({ loading: false, errorMessage: err.message || "时段加载失败" });
    }
    this.recomputeSubmitDisabled();
  },

  onSelectSlot(e) {
    const id = e.currentTarget.dataset.id;
    const found = this.data.slots.find((s) => s.id === id);
    if (!found || !found.available) return;
    this.setData({ selectedSlotId: id });
    this.recomputeSubmitDisabled();
  },

  onIssueInput(e) {
    this.setData({ issueText: e.detail.value || "" });
  },

  async onSubmitRepair(options = {}) {
    if (this.data.submitting || this.data.submitDisabled) {
      return { blocked: true, reason: "SUBMIT_DISABLED" };
    }
    this.setData({ submitting: true, errorMessage: "", toastMessage: "" });
    this.recomputeSubmitDisabled();

    const requestId = options.requestId || `req_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
    try {
      const res = await api.createOrder({
        addressId: this.data.selectedAddressId,
        category: this.data.selectedCategory,
        slotId: this.data.selectedSlotId,
        issue: this.data.issueText || "日常家政维修预约",
        requestId,
      });
      const order = res.order;
      this.setData({
        submitting: false,
        toastMessage: res.message || "报修工单创建成功",
        lastCreatedOrder: order,
        issueText: "",
      });
      if (typeof wx !== "undefined" && wx.showToast) {
        wx.showToast({ title: this.data.toastMessage, icon: "success" });
      }
      await this.refreshOrders();
      await this.onSelectCategory({ currentTarget: { dataset: { category: this.data.selectedCategory } } });
      return { ok: true, order };
    } catch (err) {
      this.setData({
        submitting: false,
        errorMessage: err.message || "提交报修失败",
      });
      this.recomputeSubmitDisabled();
      return { ok: false, error: err };
    }
  },

  async refreshOrders() {
    try {
      const orderRes = await api.listOrders();
      this.setData({ orders: orderRes.items || [] });
    } catch (err) {
      this.setData({ errorMessage: err.message || "刷新工单失败" });
    }
  },

  onAskCancelOrder(e) {
    const id = e.currentTarget.dataset.id;
    this.setData({ cancelConfirmOrderId: id });
  },

  onDismissCancelOrder() {
    this.setData({ cancelConfirmOrderId: "" });
  },

  async onConfirmCancelOrder() {
    const id = this.data.cancelConfirmOrderId;
    if (!id) return { ok: false };
    try {
      const res = await api.cancelOrder(id);
      this.setData({
        cancelConfirmOrderId: "",
        toastMessage: res.message || "工单已取消",
        errorMessage: "",
      });
      await this.refreshOrders();
      return { ok: true, order: res.order };
    } catch (err) {
      this.setData({
        cancelConfirmOrderId: "",
        errorMessage: err.message || "取消工单失败",
      });
      return { ok: false, error: err };
    }
  },
});
