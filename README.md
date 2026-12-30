# WiFi Manager（luci-app-wifimgr）

简体中文 | [English](README.en.md)

一个面向 OpenWrt / LuCI 的通用 WiFi 管理插件：集中管理无线网络、客户端、射频参数、多链路（MLO / WiFi 7）配置与诊断信息。前端使用 LuCI JavaScript 编写，后端通过 rpcd 调用 `uci`、`ubus`、`iw`、`hostapd_cli`、`wpa_cli` 等系统工具，不依赖额外运行时，也不绑定特定主板或无线芯片。

插件入口位于 **网络 → WiFi管家**（`admin/network/wifimgr`），包含「网络管理」「射频管理」「网络诊断」「运行日志」四个标签页；已连接客户端显示在「网络管理」页下方的「Clients」区域。

![WiFi Manager](screenshot.png)

## 安装

### 从 Releases 安装

1. 打开 [Releases](https://github.com/Arthur97172/luci-app-wifimgr/releases) 页面，下载对应安装包。
2. 把安装包上传到设备（例如 `/tmp`），然后安装：

   **OpenWrt 24.10 及更早（opkg）**

   ```sh
   opkg install /tmp/luci-app-wifimgr_*.ipk

   # 可选，安装简体中文语言包：
   opkg install /tmp/luci-i18n-wifimgr-zh-cn_*.ipk
   ```

   **OpenWrt 25.12+（apk）**

   ```sh
   apk add --allow-untrusted /tmp/luci-app-wifimgr-*.apk

   # 可选，安装简体中文语言包：
   apk add --allow-untrusted /tmp/luci-i18n-wifimgr-zh-cn-*.apk
   ```

3. 刷新 LuCI，入口出现在「网络 → WiFi管家」。

> 未安装语言包时界面显示英文。界面语言跟随 LuCI 的当前语言：LuCI 为简体中文时显示中文，为英文时显示英文。安装包架构为 `all`，ARM / x86 / MIPS 等平台通用。

### 从源码编译

```sh
cd openwrt
./scripts/feeds update -a
./scripts/feeds install -a
git clone https://github.com/Arthur97172/luci-app-wifimgr.git package/luci-app-wifimgr
make menuconfig     # LuCI → Applications → luci-app-wifimgr
make package/luci-app-wifimgr/compile V=s
```

编译产物位于 `bin/packages/<架构>/base/` 目录下，同时会生成 `luci-i18n-wifimgr-zh-cn` 语言包。

### 卸载

```sh
opkg remove luci-app-wifimgr    # OpenWrt 24.10 及更早
apk del luci-app-wifimgr        # OpenWrt 25.12+
```

卸载完成后会自动清理 LuCI 缓存并注销所有已登录的 LuCI 会话（升级时不会触发），已打开的管理页面需要重新登录。

## 功能

### 网络

- 列出当前所有无线接口（AP、MLO AP、Station / MLO STA、WDS、relayd、Repeater），显示 SSID、频段、状态、客户端数量等概要信息；每个网络行提供快捷启用 / 禁用按钮，无需删除重建即可临时关闭或重新开启该无线网络。
- 展开接口可查看连接详情、IP 地址、信号历史、各链路（WiFi 7）状态、TX/RX 速率与底噪，并直接编辑或移除。
- 编辑接入点时可选择 WiFi 模式（Legacy、N、AC、AX、BE），切换模式后自动适配信道宽度列表并显示或隐藏对应选项。
- 高级安全与漫游设置（接入点与 MLO 接入点）：按加密方式提供 PMF（802.11w）开关与必选提示，并按 hostapd 实际能力显示 802.11r 快速漫游、移动域（Mobility Domain）、FT over DS、802.11k RRM 与 802.11v BSS 切换；802.11r 仅在 WPA2 / WPA3 加密下可用，详情页同步显示漫游状态。
- 高级参数（接入点与 MLO 接入点）：可在折叠的「高级参数」区域设置 DTIM 周期（1–255，默认 2），接入点向导同样支持；详情页在配置后显示该值。
- 网络列表下方直接显示已连接客户端区域（原「Clients」标签页内容已并入此处），可展开查看链路详情、Neg-TTLM 并断开客户端。
- 向导式添加网络（接入点向导可选择 WiFi 模式：Legacy、N、AC、AX、BE；切换模式后自动适配信道与信道宽度列表，并按模式显示或隐藏对应选项）：
  - **接入点（Access point）**：选择射频、SSID、密码、加密方式、模式、信道 / 信道宽度、所属网络、客户端隔离、隐藏 SSID、WDS、最大客户端数。
  - **访客网络（Guest network）**：一键创建隔离访客 AP，自动分配并创建独立网桥（`br-guest`）、接口（`guest`）、DHCP 地址池（自动选择空闲的 `192.168.x.0/24` 网段）与仅允许访问外网的防火墙区域；内置冲突检测、WAN 区域校验，失败时自动回滚已创建配置。
  - **MLO 接入点（WiFi 7）**：多频段组合、WPA3 自动配置、各链路信道与带宽、禁用 EML。
  - **站点（Station）**：支持普通与 MLO 上行连接，可扫描附近网络、设置 IP 模式、BSSID 锁定、加密方式与 WDS。
  - **WDS / 桥接**：支持 WDS 四地址模式与 relayd ARP 代理。
  - **中继（Repeater）**：一个射频作为上级 STA、另一个射频作为本地 AP，自动配置 NAT 转发。
- 扫描附近网络并查看信号强度、信道、带宽与加密方式。
- 更改国家 / 地区（写入全部无线射频并通过 WiFi 重载生效，无需重启设备）。

### 客户端（网络页下方）

- 列出已连接客户端（含 MLO 客户端），显示 MAC、主机名、IP 地址、SSID、信号、TX/RX 速率、WiFi 代际、自连接以来的累计下载 / 上传流量与连接状态。
- IP 与主机名通过 DHCP 租约和 ARP 表自动匹配（包含 MLO 各链路 MAC）；累计流量来自 `iw station dump` 的 TX/RX 字节计数，重新连接后重新计数。
- 展开查看各链路详情、Neg-TTLM、802.11r / 11k / 11v 漫游能力与支持断开指定客户端。
- 支持按 SSID、射频筛选客户端，按 MAC / 主机名 / IP / SSID 搜索，并按信号、速率、累计流量、连接时长、主机名、SSID、IP 或 MAC 排序；筛选条件在自动轮询刷新后保持不变。
- 除累计流量外，还按轮询间隔计算并显示每个客户端的实时下载 / 上传速率（约每 10 秒采样更新）。
- 显示总数、WiFi 7 客户端数量与平均信号。
- 同时使用 `iw station dump` 与 hostapd/ubus `get_clients` 数据，兼容没有 `hostapd_cli` 的新版 OpenWrt 固件。

### 射频

- 顶部「全局设置」区域在同一行显示当前国家代码与提示，下方左侧提供「编辑」按钮（保存并应用后通过 WiFi 重载生效），并可按需切换全局发射功率模式。
- 按射频展示频段、信道、带宽、发射功率与实际状态。
- 展开各频段射频卡片可编辑 WiFi 模式（Legacy、N、AC、AX、BE，按频段提供可用选项），并适配信道带宽列表、随模式显示或隐藏对应选项；同时可编辑信道、信道带宽、发射功率、DFS / 背景雷达、扫描选项、LPI、TWT、传统速率、空间复用、显式 TxBF、前导码打孔（Preamble Puncturing）等。
- 每个射频卡片的「高级参数」折叠区可设置信标间隔（Beacon Interval，15–65535 ms，默认 100）、RTS/CTS 阈值（0–2347，留空关闭）、分片阈值（256–2346，留空关闭）与覆盖密度（Cell Density：默认 / 已禁用 / 正常 / 高 / 非常高）。
- 切换全局发射功率模式：法规限制（regdb）、eFuse 最大、手动（按射频设置 dBm）。MediaTek 平台映射到 mt76 的 `txpower_mode` / `sku_idx` / `txpower`；Qualcomm ath12k 平台使用标准 mac80211 `txpower`：法规限制清空 `txpower` 由 `iw phy ... set txpower auto` 自动处理，eFuse 最大固定为支持的上限 30 dBm（仍受法规与硬件限制），手动按射频写入固定 dBm。
- 扫描信道并给出推荐信道与附近网络数量。

### 网络诊断

- 芯片组 / 驱动 / 硬件 ID、固件版本、国家 / 地区、内核版本。
- 连通性检测：检测默认网关（ICMP）、`openwrt.org` 的 DNS 解析以及 `1.1.1.1` / `8.8.8.8` 的互联网可达性，显示延迟与各次尝试结果，支持手动重新检测。进入「网络诊断」时不会自动执行检测，点击「运行检测」后才采集并显示结果。
- 射频统计（含各射频实际 / 配置发射功率）与近期吞吐量曲线。
- 信道干扰与 DFS：按射频显示当前信道 / 带宽 / 信道繁忙度 / 噪声、同信道与重叠信道 AP 列表（SSID、BSSID、信号、信道、带宽、干扰类型），并从内核日志与系统日志匹配 DFS / 雷达事件。进入「网络诊断」时不会自动执行信道扫描，点击「运行扫描」后才采集并显示干扰数据。
- 客户端漫游能力：列出已连接客户端的 802.11r / 802.11k / 802.11v 支持情况、协商的 AKM 以及各项能力说明。
- MLO / WiFi 7 内部信息与各链路状态；在 MT7996 平台显示 MLD 能力详情，其他平台隐藏 MT7996 专用说明。
- 配置备份 / 恢复与快照：可下载包含 `wireless`、`network`、`dhcp`、`firewall` 的 JSON 配置备份，预览当前配置或上传备份预览各文件段落摘要与内容后选择恢复；每次恢复或回滚前自动创建当前配置快照（保存在 `/etc/wifimgr-snapshots/`，最多保留 10 个），可在「快照」对话框中创建、预览、回滚或删除快照，写入后自动校验并按需重载网络 / DHCP / 防火墙 / WiFi 服务；同时兼容旧版纯无线 `.txt` 配置备份。
- 原生菜单显示：在同一卡片内提供三个独立开关，分别控制「网络 → 无线」「状态 → 信道分析」「状态 → 实时信息 → 无线」的显示或隐藏，默认全部隐藏；切换后刷新 LuCI 使侧边栏菜单生效。
- LuCI 更新：显示完整已安装版本（`1.9.6-r1`），从 GitHub Releases 检查最新版本；检查更新后始终可点击安装更新：存在更高版本时升级安装，否则覆盖安装最新 Release（当前版本更高时需确认降级）。自动识别 `.apk` / `.ipk`，同步更新已安装的中文语言包，并在 GitHub 提供摘要时用 SHA-256 校验下载文件。

### 运行日志

- 系统日志始终直接展示（无需展开），支持关键词过滤（多个关键词以空格分隔，同时匹配）、下载与清空；清空后日志区域保持显示。
- 如设备安装了可选的 `mlo-steerd` 动态 MLO 链路引导守护进程（存在 `/root/mlo-steerd.sh`、运行中的进程或对应 UCI 配置），此页会额外显示 `mlo-steerd` 卡片，提供守护进程启停、引导模式切换（自动 / 全部链路启用 / 仅 5 GHz）与守护进程日志；未安装该守护进程时不会显示。

## 设备兼容性

- 不局限于 MT7996 / BPI-R4。后端通过 `/sys/class/ieee80211/*`、`iw dev`、`iw phy`、UCI、sysfs 与内核日志动态发现 PHY、射频、频段和硬件信息，适用于基于 OpenWrt 的通用 WiFi 设备。
- 明确兼容以下无线芯片 / 平台：
  - **MediaTek mt76 / mt7996 family**：MT7996 / MT7996AV、MT7995 / MT7995AV、MT7992 / MT7991
  - **MediaTek mt7925**：MT7925 / MT7927
  - **Qualcomm ath12k**：QCN9274 / QCN6274、WCN7850 / WCN7851
  - **Intel iwlwifi**：BE200（以及其他 WiFi 7 BE 系列）
  - 以及其他使用标准 mac80211 / nl80211 / hostapd 的 OpenWrt WiFi 设备（如 RTQ7300T、MT7915、ath11k 等）。
- 射频 ID 与频段从 `/etc/config/wireless` 读取，不再写死 `radio0/radio1/radio2`；6 GHz 判断依据 `band` / `hwmode`，`11be` 不再被误判为 6 GHz。
- 天线数量解析同时兼容旧版 `antenna_mask` 与新版按 `Band N:` 输出的 NSS / streams 格式。
- 没有 `hostapd_cli` / `wpa_cli` 时自动回退到 hostapd ubus `get_status` / `get_clients` / `del_client` 与 `iw dev <if> link`，确保新版 OpenWrt 上状态、客户端与断开操作可用。
- 固件版本在缺少 mt76 debugfs 时从内核日志提取；非 mt76 驱动自动隐藏 mt76 专用的 SKU / TX 功率模式和高级射频选项，保留通用信道、带宽、功率、国家等设置。
- DFS 状态、mt76 调试信息等都按实际 PHY 自动匹配；MT7996 系列专用的开机 TX 功率修正脚本仅在检测到 mt76 `sku_disable` 调试接口时生效，其他设备自动跳过。
- 6 GHz 频段自动限制为 WPA3 / OWE 加密，并按实际可用频段提供信道、带宽与加密选项。

## 界面

- 自动跟随 LuCI 亮色 / 暗色主题，不需要手动切换。
- 适配 `luci-theme-bootstrap`（OpenWrt 24.10 / 25.12 默认主题）与 `luci-theme-argon` 2.x / 3.x。
- 手机优先布局：窄屏下状态头部折叠、对话框变为底部抽屉、按钮与表单改为单列并适配安全区域（刘海屏）。
- 语言跟随 LuCI 设置：英文环境显示英文，简体中文环境显示简体中文。

## 主题与兼容性

- 颜色优先取自主题暴露的 CSS 变量（Bootstrap 的 `--background-color-*`、`--text-color-*`，Argon 的 `--surface-*`、`--text-*`），没有变量时使用内置的亮色 / 暗色调色板。
- 暗色模式通过 `data-darkmode`、`data-argon-mode` 等主题标记判断；Argon 2 没有标记时，按页面背景亮度自动判断。
- 主题切换（包括跟随系统深色模式）会在页面打开期间自动生效，不需要刷新。
- 在窄屏（手机）下：状态头部默认折叠为摘要行，弹窗以底部抽屉形式出现并带滑入动画，表单标签与控件纵向排列，按钮占满行宽，页面适配 `safe-area-inset-*`。

## 附加组件

- **MT7996 系列开机 TX 功率修正**（`/etc/hotplug.d/net/99-mt76-txpower-fix`）：仅在检测到 mt76 `sku_disable` 调试接口时生效，修正冷启动后 MT7996 / MT7995 / MT7992 系列部分频段发射功率异常的问题；其他设备不执行任何操作。同一 PHY 只运行一个修正任务，并带超时保护。
- **mlo-steerd**：可选的 MLO 链路引导守护进程，不由本插件捆绑；如已安装则插件会在「运行日志」页显示控制卡片。

## 安全说明

- 本插件的权限等同于 root：可以修改无线配置、重启 WiFi / 设备、执行系统命令。请只在受信任的局域网内使用 LuCI，不要把管理页面暴露到公网。
- 所有接口都要求 LuCI 会话与 CSRF token；权限通过 rpcd ACL 限制为所需的 `uci`、`ubus`、`iw`、`hostapd_cli`、`wpa_cli` 与调试文件路径。
- 密码等输入框默认隐藏显示；危险操作（移除网络、断开客户端、禁用射频、切换国家等）都会先确认。
- 配置备份在浏览器本地下载；恢复、回滚与快照均通过 LuCI / rpcd 在本机写入，不经过第三方服务。
- 自更新仅从固定 GitHub Releases 仓库通过 HTTPS 下载安装包，严格校验版本号和资源名称，并以 root 权限执行 `apk` / `opkg` 安装。

## 项目结构

```text
luci-app-wifimgr/
├── Makefile                                  # OpenWrt / LuCI 打包定义
├── htdocs/luci-static/resources/
│   ├── view/wifimgr/index.js                 # 主界面视图（网络管理+客户端 / 射频管理 / 网络诊断 / 运行日志）
│   └── wifimgr/
│       ├── system.js                         # 系统访问层（uci / ubus / iw / sysfs / 命令）
│       ├── wireless.js                       # 无线配置逻辑层
│       ├── wizard.js                         # 业务与向导层
│       ├── theme.js                          # LuCI 亮 / 暗主题桥接
│       └── ui.css                            # 主题变量驱动的样式与移动端适配
├── po/
│   ├── templates/wifimgr.pot                 # 翻译模板
│   └── zh_Hans/wifimgr.po                    # 简体中文翻译
├── root/
│   ├── etc/hotplug.d/net/99-mt76-txpower-fix
│   ├── usr/libexec/wifimgr-update           # GitHub Releases 自更新辅助脚本
│   └── usr/share/
│       ├── luci/menu.d/                      # 菜单与原生菜单显隐配置
│       └── rpcd/acl.d/                       # rpcd 权限定义
└── .github/workflows/build.yml               # 自动编译 ipk / apk 并发布 Release
```

## 许可证

[GPL-3.0-only](LICENSE)
