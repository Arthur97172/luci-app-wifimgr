# WiFi Manager (luci-app-wifimgr)

[简体中文](README.md) | English

A general-purpose WiFi management plugin for OpenWrt / LuCI: manage wireless networks, clients, radio parameters, multi-link (MLO / WiFi 7) configuration and diagnostics in one place. The frontend is written in LuCI JavaScript; the backend uses rpcd to call `uci`, `ubus`, `iw`, `hostapd_cli`, `wpa_cli` and other system tools. No extra runtime is required and it is not tied to a specific board or wireless chip.

The page lives under **Network → WiFi Manager** (`admin/network/wifimgr`) and has four tabs: **Network Management**, **Radio Management**, **Network Diagnostics** and **Running Logs**. Connected clients are shown in the **Clients** section below the network list on the Network Management tab.

![WiFi Manager](screenshot.png)

## Installation

### From Releases

1. Open the [Releases](https://github.com/Arthur97172/luci-app-wifimgr/releases) page and download the package for your release.
2. Upload it to the router (for example to `/tmp`) and install:

   **OpenWrt 24.10 and earlier (opkg)**

   ```sh
   opkg install /tmp/luci-app-wifimgr_*.ipk

   # Optional Simplified Chinese language pack:
   opkg install /tmp/luci-i18n-wifimgr-zh-cn_*.ipk
   ```

   **OpenWrt 25.12+ (apk)**

   ```sh
   apk add --allow-untrusted /tmp/luci-app-wifimgr-*.apk

   # Optional Simplified Chinese language pack:
   apk add --allow-untrusted /tmp/luci-i18n-wifimgr-zh-cn-*.apk
   ```

3. Reload LuCI; the entry appears under **Network → WiFi Manager**.

> Without the language pack the interface is in English. The language follows LuCI: English when LuCI is in English, Simplified Chinese when LuCI is in Simplified Chinese. The package is architecture `all`, so the same build works on ARM, x86 and MIPS.

### From source

```sh
cd openwrt
./scripts/feeds update -a
./scripts/feeds install -a
git clone https://github.com/Arthur97172/luci-app-wifimgr.git package/luci-app-wifimgr
make menuconfig     # LuCI → Applications → luci-app-wifimgr
make package/luci-app-wifimgr/compile V=s
```

The package is written to `bin/packages/<arch>/base/`, together with the `luci-i18n-wifimgr-zh-cn` language package.

### Uninstall

```sh
opkg remove luci-app-wifimgr    # OpenWrt 24.10 and earlier
apk del luci-app-wifimgr        # OpenWrt 25.12+
```

When uninstalling (not upgrading), LuCI caches are cleared and all active LuCI login sessions are signed out; open admin pages must log in again.

## Features

### Networks

- Lists every wireless interface (AP, MLO AP, Station / MLO STA, WDS, relayd, Repeater) with SSID, band, state and client count; each row has a quick enable / disable button to temporarily turn a wireless network off or back on without deleting it.
- Expanding an interface shows connection details, IP address, signal history, per-link (WiFi 7) status, TX/RX rates and noise floor, with quick Edit and Remove actions.
- Editing an access point lets you choose the WiFi mode (Legacy, N, AC, AX, BE); changing the mode adapts the channel width list and shows or hides the relevant options.
- Advanced security and roaming settings (access point and MLO access point): PMF (802.11w) selection with encryption-aware requirements, plus hostapd-capability-gated 802.11r fast roaming, Mobility Domain, FT over DS, 802.11k RRM and 802.11v BSS transition; 802.11r is only available with WPA2 / WPA3 encryption, and the status is shown in the detail view.
- Advanced parameters (access point and MLO access point): a collapsible **Advanced parameters** section lets you set the DTIM period (1–255, default 2); the AP wizard supports it too, and the detail view shows it once configured.
- The connected **Clients** section is shown directly below the network list (the former Clients tab has been merged here); expand a client for per-link details, Neg-TTLM and disconnect.
- Wizard-based creation (the Access point wizard lets you choose the WiFi mode — Legacy, N, AC, AX or BE — and adapts the channel and channel width lists, showing or hiding them as appropriate):
  - **Access point**: radio, SSID, password, encryption, mode, channel / channel width, network, client isolation, hidden SSID, WDS and max clients.
  - **Guest network**: one-click isolated guest AP that automatically provisions a dedicated bridge (`br-guest`), interface (`guest`), DHCP pool (auto-selecting a free `192.168.x.0/24` subnet) and an internet-only firewall zone; it detects conflicts, validates the WAN zone and rolls back partial changes on failure.
  - **MLO access point (WiFi 7)**: multi-band link selection, automatic WPA3, per-link channel and width, disable EML.
  - **Station**: legacy or MLO uplink, nearby network scan, IP mode, BSSID lock, encryption and WDS.
  - **WDS / Bridge**: WDS 4-address mode or relayd ARP proxy.
  - **Repeater**: one radio as upstream STA and another as local AP, with NAT forwarding configured automatically.
- Scan nearby networks and inspect signal, channel, width and encryption.
- Change country / regulatory domain on all radios (applied via WiFi reload, no reboot required).

### Clients (below Networks)

- Lists connected clients (including MLO clients) with MAC, hostname, IP address, SSID, signal, TX/RX rates, WiFi generation, cumulative download / upload traffic since association and connection state.
- IP and hostname are resolved automatically from DHCP leases and the ARP table (including per-link MLO MACs); cumulative traffic comes from the `iw station dump` TX/RX byte counters and resets when the client reconnects.
- Expanding a client shows per-link details, Neg-TTLM, 802.11r / 11k / 11v roaming capabilities, and allows disconnecting that client.
- Filter clients by SSID or radio, search by MAC / hostname / IP / SSID, and sort by signal, speed, traffic, connected time, hostname, SSID, IP or MAC; filters and sorting persist across automatic polling updates.
- In addition to cumulative traffic, a live download / upload throughput rate is calculated for each client between polls (sampled about every 10 seconds).
- Shows total clients, WiFi 7 client count and average signal.
- Combines `iw station dump` with hostapd/ubus `get_clients`, so it works on newer OpenWrt images without `hostapd_cli`.

### Radios

- The top **Global settings** card shows the current country code and hint on one line, with an Edit button below on the left (saves and applies via WiFi reload), and, where supported, the global TX power mode.
- Shows band, channel, width, TX power and live state per radio.
- Expanding each band's radio card lets you edit the WiFi mode (Legacy, N, AC, AX, BE — with only compatible choices per band), adapting the channel width list and showing or hiding options by mode; also edit channel, channel width, TX power, DFS / background radar, scan options, LPI, TWT, legacy rates, spatial reuse, explicit TxBF and preamble puncturing.
- Each radio card has an **Advanced parameters** collapsible for Beacon Interval (15–65535 ms, default 100), RTS/CTS Threshold (0–2347, blank = off), Fragmentation Threshold (256–2346, blank = off) and Cell Density (default / Disabled / Normal / High / Very High).
- Switch global TX power mode: regulatory (regdb), eFuse max, or manual per-radio dBm. MediaTek platforms map to mt76's `txpower_mode` / `sku_idx` / `txpower`; Qualcomm ath12k platforms use standard mac80211 `txpower`: regulatory clears `txpower` so `iw phy ... set txpower auto` applies driver/regdb limits, eFuse max fixes power at the supported 30 dBm ceiling (still clamped by regulatory and hardware limits), and manual writes the fixed per-radio dBm value.
- Scan channels to get recommended channels and nearby network counts.

### Network Diagnostics

- Chipset / driver / hardware ID, firmware version, country / regulatory domain and kernel version.
- Connectivity check: checks the default gateway (ICMP), DNS resolution of `openwrt.org`, and Internet reachability via `1.1.1.1` / `8.8.8.8`, showing latency and per-attempt results, with a manual re-test button. Opening Network Diagnostics does not run the check automatically; click Run test to collect and display results.
- Radio statistics (including actual / configured TX power per radio) and recent throughput sparklines.
- Channel interference and DFS: per-radio channel / width / channel busy percentage / noise, co-channel and overlapping AP lists (SSID, BSSID, signal, channel, width, interference type), and DFS / radar events matched from the kernel and system logs. Opening Network Diagnostics does not run a channel scan automatically; click Run scan to collect and display interference data.
- Client roaming capabilities: lists connected clients' 802.11r / 802.11k / 802.11v support, negotiated AKM and an explanation of each capability.
- MLO / WiFi 7 internals and per-link state; the MT7996 MLD capabilities breakdown appears on MT7996 platforms and is hidden elsewhere.
- Configuration backup / restore and snapshots: download a JSON bundle covering `wireless`, `network`, `dhcp` and `firewall`, preview the current configs or upload a backup to inspect section summaries and contents before restoring selected files; a snapshot of the current configuration is created automatically before every restore or rollback (stored in `/etc/wifimgr-snapshots/`, up to 10 kept), and snapshots can be created, previewed, rolled back or deleted from the Snapshots dialog. Writes are verified and related network / DHCP / firewall / WiFi services are reloaded as needed. Legacy plain wireless `.txt` backups remain supported.
- Native menu visibility: three independent switches in the same card control showing or hiding Network → Wireless, Status → Channel Analysis, and Status → Realtime Graphs → Wireless; all are hidden by default, and changes take effect in the sidebar after reloading LuCI.
- LuCI update card: shows the installed full version (`1.9.7-r1`), checks GitHub Releases for the latest version. After checking, Install update is always enabled: it upgrades when a newer version exists, otherwise reinstalls/overwrites the latest release (downgrade requires confirmation when the installed version is newer). It selects `.apk` or `.ipk` automatically, updates the installed Chinese language pack together, and verifies downloaded files with SHA-256 when GitHub provides a digest.

### Running Logs

- View, filter (space-separated keywords matched with AND), download and clear the system log; the log is always displayed without expanding, and the log area stays visible after clearing.
- If the optional `mlo-steerd` dynamic MLO link steering daemon is installed (script `/root/mlo-steerd.sh`, running process or UCI config present), an extra `mlo-steerd` card appears on this tab with daemon start/stop, steering mode (Auto / All links ON / 5G only) and daemon log; it is hidden when the daemon is not installed.

## Device compatibility

- Not limited to MT7996 / BPI-R4. The backend discovers PHYs, radios, bands and hardware dynamically from `/sys/class/ieee80211/*`, `iw dev`, `iw phy`, UCI, sysfs and the kernel log, so it works with generic OpenWrt WiFi devices.
- Explicitly supported wireless chipsets / platforms:
  - **MediaTek mt76 / mt7996 family**: MT7996 / MT7996AV, MT7995 / MT7995AV, MT7992 / MT7991
  - **MediaTek mt7925**: MT7925 / MT7927
  - **Qualcomm ath12k**: QCN9274 / QCN6274, WCN7850 / WCN7851
  - **Intel iwlwifi**: BE200 (and other WiFi 7 BE series)
  - Plus other standard mac80211 / nl80211 / hostapd OpenWrt WiFi devices (RTQ7300T, MT7915, ath11k, ...).
- Radio IDs and bands are read from `/etc/config/wireless` instead of hardcoding `radio0/radio1/radio2`; 6 GHz detection uses `band` / `hwmode`, and `11be` is no longer misclassified as 6 GHz.
- Antenna counting supports both legacy `antenna_mask` and newer `Band N:` NSS / streams output.
- When `hostapd_cli` / `wpa_cli` are missing, the plugin falls back to hostapd ubus `get_status` / `get_clients` / `del_client` and `iw dev <if> link`, so status, client lists and disconnect work on newer OpenWrt builds.
- Firmware version falls back to the kernel log when mt76 debugfs is absent; non-mt76 drivers hide mt76-only SKU / TX-power-mode and advanced radio knobs while keeping generic channel, width, power and country settings.
- DFS state and mt76 debug data are matched to the actual PHY automatically; the MT7996-family boot-time TX power fix only runs when the mt76 `sku_disable` debugfs entry exists and is skipped on other devices.
- The 6 GHz band is automatically restricted to WPA3 / OWE encryption, and channel, width and encryption options follow the bands actually available.

## Interface

- Automatically follows the LuCI light / dark theme; no manual switch.
- Supports `luci-theme-bootstrap` (the OpenWrt 24.10 / 25.12 default) and `luci-theme-argon` 2.x / 3.x.
- Mobile-first layout: on narrow screens the status header collapses, dialogs become bottom sheets, buttons and forms become single-column, and safe-area / notch insets are respected.
- Language follows LuCI settings: English in English environments, Simplified Chinese in `zh_Hans`.

## Theme and compatibility

- Colors come from the theme's CSS variables where available (Bootstrap `--background-color-*`, `--text-color-*`; Argon `--surface-*`, `--text-*`), with built-in light / dark palettes as fallback.
- Dark mode is detected through `data-darkmode`, `data-argon-mode` and similar theme markers; Argon 2 without markers is detected by page background luminance.
- Theme changes (including following the OS dark mode) take effect while the page is open, without reloading.
- On phones: the status header is collapsed by default into a summary row, modals appear as bottom sheets with a slide-up animation, form labels and controls stack vertically, buttons span the full width, and the page respects `safe-area-inset-*`.

## Bundled helpers

- **MT7996-family boot-time TX power fix** (`/etc/hotplug.d/net/99-mt76-txpower-fix`): only acts when the mt76 `sku_disable` debugfs entry is present, fixing low TX power on some radios after cold boot on MT7996 / MT7995 / MT7992 family devices; it does nothing on other devices. One worker per PHY with a timeout guard.
- **mlo-steerd**: optional MLO link steering daemon, not bundled with this plugin; if installed, the plugin shows a control card on the Running Logs tab.

## Security notes

- The plugin has root-equivalent privileges: it can change wireless configuration, restart WiFi / the device and execute system commands. Use LuCI only on a trusted LAN and never expose the management page to the public internet.
- All endpoints require a LuCI session and CSRF token; rpcd ACL grants only the required `uci`, `ubus`, `iw`, `hostapd_cli`, `wpa_cli` and debugfs paths.
- Password fields are masked by default; destructive actions (removing a network, disconnecting a client, disabling a radio, changing country, etc.) ask for confirmation first.
- Config backups are downloaded locally in the browser; restores, rollbacks and snapshots are written on the device through LuCI / rpcd, without third-party services.
- Self-update only downloads packages from the fixed GitHub Releases repository over HTTPS, validates version and asset names, and runs `apk` / `opkg` with root privileges.

## Project layout

```text
luci-app-wifimgr/
├── Makefile                                  # OpenWrt / LuCI packaging
├── htdocs/luci-static/resources/
│   ├── view/wifimgr/index.js                 # Main view (Network Management + Clients / Radio Management / Network Diagnostics / Running Logs)
│   └── wifimgr/
│       ├── system.js                         # System access layer (uci / ubus / iw / sysfs / commands)
│       ├── wireless.js                       # Wireless configuration logic
│       ├── wizard.js                         # Business logic and wizards
│       ├── theme.js                          # LuCI light / dark theme bridge
│       └── ui.css                            # Theme-variable styles and mobile layout
├── po/
│   ├── templates/wifimgr.pot                 # Translation template
│   └── zh_Hans/wifimgr.po                    # Simplified Chinese translation
├── root/
│   ├── etc/hotplug.d/net/99-mt76-txpower-fix
│   ├── usr/libexec/wifimgr-update           # GitHub Releases self-update helper
│   └── usr/share/
│       ├── luci/menu.d/                      # Menu and native-menu visibility config
│       └── rpcd/acl.d/                       # rpcd permissions
└── .github/workflows/build.yml               # Automated ipk / apk build and Release
```

## License

[GPL-3.0-only](LICENSE)
