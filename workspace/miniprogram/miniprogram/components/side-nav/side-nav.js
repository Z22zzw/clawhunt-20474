Component({
  properties: {
    activeGroup: {
      type: String,
      value: "new-repair",
    },
    isNarrow: {
      type: Boolean,
      value: false,
    },
    drawerOpen: {
      type: Boolean,
      value: false,
    },
    reducedMotion: {
      type: Boolean,
      value: false,
    },
  },
  data: {
    groups: [
      { id: "new-repair", label: "新建报修", desc: "地址选择与预约" },
      { id: "my-orders", label: "我的工单", desc: "进度查询与取消" },
      { id: "service-guide", label: "服务说明", desc: "价目与测试说明" },
    ],
  },
  methods: {
    onToggleDrawer() {
      const next = !this.properties.drawerOpen;
      this.triggerEvent("toggleDrawer", { open: next });
    },
    onSelectGroup(e) {
      const group = e.currentTarget.dataset.group;
      if (!group) return;
      this.triggerEvent("select", { group });
      if (this.properties.isNarrow && this.properties.drawerOpen) {
        this.triggerEvent("toggleDrawer", { open: false });
      }
    },
  },
});
