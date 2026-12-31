#
# Copyright (C) 2026 Arthur97172 <Arthur97172@users.noreply.github.com>
#
# This is free software, licensed under the GNU General Public License v3.0
# (SPDX: GPL-3.0-only).
#

include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-wifimgr
PKG_VERSION:=2.1.0
PKG_RELEASE:=1

PKG_LICENSE:=GPL-3.0-only
PKG_LICENSE_FILES:=LICENSE
PKG_MAINTAINER:=Arthur97172 <Arthur97172@users.noreply.github.com>


LUCI_TITLE:=LuCI WiFi Manager
LUCI_DESCRIPTION:=LuCI WiFi manager for OpenWrt Manager.
LUCI_DEPENDS:=+luci-base +curl +jsonfilter
LUCI_PKGARCH:=all
PKG_PO_VERSION:=$(PKG_VERSION)-r$(PKG_RELEASE)

define Package/luci-app-wifimgr/postinst
#!/bin/sh
# Stamp the package version into the WebUI top-bar label.
# Single source of truth = PKG_VERSION above; bumping it updates the UI automatically.
sed -i 's/@@PKG_VERSION@@/$(PKG_VERSION)-r$(PKG_RELEASE)/' \
	"$${IPKG_INSTROOT}/www/luci-static/resources/view/wifimgr/index.js" 2>/dev/null
if [ -z "$${IPKG_INSTROOT:-}" ]; then
	# Drop LuCI server-side caches and invalidate browser-cached WebUI modules.
	rm -f /tmp/luci-indexcache* 2>/dev/null || true
	rm -rf /tmp/luci-modulecache/* 2>/dev/null || true
	for _wm_js in /www/luci-static/resources/view/wifimgr/*.js \
		/www/luci-static/resources/wifimgr/*.js \
		/www/luci-static/resources/wifimgr/*.css; do
		if [ -f "$$_wm_js" ]; then
			touch "$$_wm_js" 2>/dev/null || true
		fi
	done
	# Some themes (e.g. argon) embed this token in LuCI's module URLs; bumping
	# it makes the browser fetch the new modules after an upgrade.
	for _wm_ver in /www/luci-static/*/js-version; do
		if [ -f "$$_wm_ver" ]; then
			printf '%s%06d\n' "$$(date +%s)" "$$$$" | cut -c1-16 > "$$_wm_ver" 2>/dev/null || true
		fi
	done
fi
[ -x "$${IPKG_INSTROOT}/etc/init.d/mlo-steerd" ] && \
	"$${IPKG_INSTROOT}/etc/init.d/mlo-steerd" enable
exit 0
endef

# On uninstall (not upgrade): clear all LuCI runtime caches and active login
# sessions, then restart rpcd so logged-in browsers are signed out immediately.
define Package/luci-app-wifimgr/postrm
#!/bin/sh
[ -n "$${IPKG_INSTROOT:-}" ] && exit 0
case "$${1:-}" in
	upgrade) exit 0 ;;
esac
rm -f /tmp/luci-indexcache* 2>/dev/null || true
rm -rf /tmp/luci-modulecache/* 2>/dev/null || true
rm -rf /tmp/luci-sessions/* /var/run/rpcd/sessions/* /tmp/run/rpcd/sessions/* 2>/dev/null || true
if [ -d /www/luci-static/resources/view/wifimgr ]; then
	find /www/luci-static/resources/view/wifimgr -type f -name '*.js' -exec touch {} + 2>/dev/null || true
fi
if [ -x /etc/init.d/rpcd ]; then
	/etc/init.d/rpcd restart >/dev/null 2>&1 || true
fi
exit 0
endef

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
