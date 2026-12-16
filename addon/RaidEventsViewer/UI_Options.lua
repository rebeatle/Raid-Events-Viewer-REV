-- UI_Options.lua — ventana de opciones (pestañas Config y Logs)
local REV = REV
local UI = REV.UI

local FRAME_W, FRAME_H = 560, 480
local OPTIONS_TABS = { "config", "logs" }

-------------------------------------------------------------------------------
-- Logs
-------------------------------------------------------------------------------
local LVL_COLOR = { INFO = "bbbbbb", WARN = "ffd100", ERROR = "ff4040", CHANGE = "33ccff", DEBUG = "888888" }

UI.optionsBuilders.logs = function(panel)
  local T = REV.T
  local clear = UI.MakeButton(panel, T("logs_clear"), 110, function()
    wipe(REV.db.log); panel.refresh()
  end)
  clear:SetPoint("TOPLEFT", panel, "TOPLEFT", 6, -4)
  local dbg = UI.MakeCheck(panel, "REV_DebugCheck", T("logs_debug"), 130, 0,
    function() return REV.debug end,
    function(v) REV.debug = v end)

  panel.empty = panel:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
  panel.empty:SetPoint("TOPLEFT", panel, "TOPLEFT", 20, -60)
  panel.empty:SetText(T("logs_empty"))

  local area = CreateFrame("Frame", nil, panel)
  area:SetPoint("TOPLEFT", panel, "TOPLEFT", 0, -36)
  area:SetPoint("BOTTOMRIGHT", panel, "BOTTOMRIGHT", 0, 0)

  local function items()
    local out, src = {}, REV.db.log
    for i = #src, 1, -1 do out[#out + 1] = src[i] end
    return out
  end
  local function initRow(row)
    row:SetHighlightTexture("Interface\\QuestFrame\\UI-QuestTitleHighlight")
    row.text = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    row.text:SetPoint("LEFT", row, "LEFT", 4, 0)
    row.text:SetWidth(496); row.text:SetJustifyH("LEFT")
    row:SetScript("OnEnter", function(self)
      if not self.it then return end
      GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
      GameTooltip:AddLine(REV.Esc(self.it.msg), 1, 1, 1, 1)
      GameTooltip:Show()
    end)
    row:SetScript("OnLeave", function() GameTooltip:Hide() end)
  end
  local function fillRow(row, it)
    row.it = it
    row.text:SetText(string.format("|cff777777%s|r |cff%s%-6s|r %s", date("%H:%M:%S", it.ts),
      LVL_COLOR[it.lvl] or "bbbbbb", it.lvl, REV.Esc(REV.Truncate(it.msg, 92))))
  end
  panel.list = UI.CreateList(area, "REV_LogList", 17, 19, initRow, fillRow, items)
  panel.refresh = function()
    dbg.refresh()
    local n = panel.list:Update()
    if n == 0 then panel.empty:Show() else panel.empty:Hide() end
  end
  REV.OnLog = function() if panel:IsShown() then panel.refresh() end end
end

-------------------------------------------------------------------------------
-- Config
-------------------------------------------------------------------------------
-- Encabezado de sección con icono (engranaje) + título.
local function section(panel, text, y)
  local ico = UI.MakeIcon(panel, 14, REV.ICONS.gear)
  ico:SetPoint("TOPLEFT", panel, "TOPLEFT", 8, y - 2)
  local fs = panel:CreateFontString(nil, "OVERLAY", "GameFontNormal")
  fs:SetPoint("TOPLEFT", panel, "TOPLEFT", 26, y)
  fs:SetText(text)
  return fs
end

UI.optionsBuilders.config = function(panel)
  local T, c = REV.T, REV.db.config
  local controls = {}

  section(panel, T("cfg_data"), -4)
  panel.statusFS = panel:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  panel.statusFS:SetPoint("TOPLEFT", panel, "TOPLEFT", 12, -20)

  local lbl = panel:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  lbl:SetPoint("TOPLEFT", panel, "TOPLEFT", 12, -38)
  lbl:SetText(T("cfg_path_label"))
  local pathBox = CreateFrame("EditBox", "REV_PathBox", panel, "InputBoxTemplate")
  pathBox:SetWidth(496); pathBox:SetHeight(20)
  pathBox:SetPoint("TOPLEFT", panel, "TOPLEFT", 16, -54)
  pathBox:SetAutoFocus(false); pathBox:SetMaxLetters(250)
  pathBox:SetScript("OnEnterPressed", function(self) REV:SetPath(self:GetText()); self:ClearFocus() end)
  pathBox:SetScript("OnEditFocusLost", function(self) REV:SetPath(self:GetText()) end)
  pathBox:SetScript("OnEscapePressed", function(self) self:SetText(c.addonPath); self:ClearFocus() end)
  panel.pathBox = pathBox
  local hint = panel:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  hint:SetPoint("TOPLEFT", panel, "TOPLEFT", 12, -78)
  hint:SetWidth(500); hint:SetJustifyH("LEFT"); hint:SetJustifyV("TOP")
  hint:SetText("|cff999999" .. T("cfg_path_hint") .. "|r")

  section(panel, T("cfg_alarm"), -118)
  controls[#controls + 1] = UI.MakeCycle(panel, 10, -136, 175, T("cfg_alarm_min"),
    function() return { 0, 15, 30, 60, 120 } end,
    function(v) return v == 0 and T("cfg_off") or T("cfg_min", v) end,
    function() return c.alarmMin end,
    function(v) c.alarmMin = v; REV:RefreshAll() end)
  controls[#controls + 1] = UI.MakeCycle(panel, 192, -136, 175, T("cfg_scope"),
    function() return { "mine", "all" } end,
    function(v) return T("scope_" .. v) end,
    function() return c.alarmScope end,
    function(v) c.alarmScope = v; REV:RefreshAll() end)
  controls[#controls + 1] = UI.MakeCheck(panel, "REV_SoundCheck", T("cfg_sound"), 374, -130,
    function() return c.alarmSound end, function(v) c.alarmSound = v end)

  section(panel, T("cfg_hud"), -170)
  controls[#controls + 1] = UI.MakeCheck(panel, "REV_HudShowCheck", T("cfg_hud_show"), 6, -186,
    function() return c.hudShow end, function(v) c.hudShow = v; REV:RefreshAll() end)
  controls[#controls + 1] = UI.MakeCheck(panel, "REV_HudLockCheck", T("cfg_hud_lock"), 176, -186,
    function() return c.hudLocked end, function(v) c.hudLocked = v end)
  controls[#controls + 1] = UI.MakeCheck(panel, "REV_HudMineCheck", T("cfg_hud_mine"), 346, -186,
    function() return c.hudOnlyMine end, function(v) c.hudOnlyMine = v; REV:RefreshAll() end)
  controls[#controls + 1] = UI.MakeCycle(panel, 10, -218, 175, T("cfg_hud_rows"),
    function() return { 1, 2, 3, 4, 5, 6 } end,
    function(v) return tostring(v) end,
    function() return c.hudRows end,
    function(v) c.hudRows = v; REV:RefreshAll() end)

  section(panel, T("cfg_misc"), -250)
  controls[#controls + 1] = UI.MakeCheck(panel, "REV_MinimapCheck", T("cfg_minimap"), 6, -266,
    function() return c.minimapShow end, function(v) c.minimapShow = v; REV:RefreshAll() end)

  -- Apariencia: fondo, opacidad, iconos del juego y tamaño de texto (cambio en vivo).
  section(panel, T("cfg_appearance"), -296)
  controls[#controls + 1] = UI.MakeCycle(panel, 10, -314, 180, T("cfg_theme"),
    function() return REV.THEME_ORDER end,
    function(v) return T("theme_" .. v) end,
    function() return c.theme end,
    function(v) c.theme = v; UI.ApplyTheme(); REV:RefreshAll() end)
  controls[#controls + 1] = UI.MakeCycle(panel, 196, -314, 180, T("cfg_alpha"),
    function() return REV.THEME_ALPHAS end,
    function(v) return T("alpha_pct", math.floor(v * 100 + 0.5)) end,
    function() return c.themeAlpha end,
    function(v) c.themeAlpha = v; UI.ApplyTheme(); REV:RefreshAll() end)
  local resetApp = UI.MakeButton(panel, T("btn_resetappearance"), 150, function() REV:ResetAppearance() end)
  resetApp:SetPoint("TOPLEFT", panel, "TOPLEFT", 372, -314)

  controls[#controls + 1] = UI.MakeCheck(panel, "REV_IconsCheck", T("cfg_icons"), 6, -342,
    function() return c.showIcons end,
    function(v) c.showIcons = v; REV:RefreshAll() end)
  controls[#controls + 1] = UI.MakeCheck(panel, "REV_BigTextCheck", T("cfg_bigtext"), 196, -342,
    function() return c.bigText end,
    function(v) c.bigText = v; UI.ApplyTheme(); REV:RefreshAll() end)

  local test = UI.MakeButton(panel, T("btn_testalarm"), 120, function() REV:TestAlarm() end)
  test:SetPoint("TOPLEFT", panel, "TOPLEFT", 10, -372)
  local demo = UI.MakeButton(panel, T("btn_demo"), 120, function() REV:SetDemo(not REV.demoMode) end)
  demo:SetPoint("LEFT", test, "RIGHT", 8, 0)
  local reset = UI.MakeButton(panel, T("btn_resetcache"), 120, function()
    REV:ResetCache(); REV:Print(T("cache_reset"))
  end)
  reset:SetPoint("LEFT", demo, "RIGHT", 8, 0)

  panel.refresh = function()
    panel.statusFS:SetText(REV:StatusText())
    if not pathBox:HasFocus() then pathBox:SetText(c.addonPath or "") end
    for _, ctl in ipairs(controls) do ctl.refresh() end
    demo:SetText(REV.demoMode and T("btn_demo_off") or T("btn_demo"))
  end
end

-------------------------------------------------------------------------------
-- Ventana
-------------------------------------------------------------------------------
function REV:BuildOptions()
  local T = REV.T
  local f = UI.MakeWindow("REV_OptionsFrame", FRAME_W, FRAME_H, "|cff888888— " .. T("win_options") .. "|r", 80, -60)

  f.tabButtons = {}
  for i, name in ipairs(OPTIONS_TABS) do
    f.tabButtons[name] = UI.MakeTabButton(f, i, T("tab_" .. name), function() UI.SelectOptionsTab(name) end)
  end

  for _, name in ipairs(OPTIONS_TABS) do
    local p = CreateFrame("Frame", nil, f)
    p:SetPoint("TOPLEFT", f, "TOPLEFT", 16, -66)
    p:SetPoint("BOTTOMRIGHT", f, "BOTTOMRIGHT", -16, 16)
    p:Hide()
    UI.optionsPanels[name] = p
    if UI.optionsBuilders[name] then
      REV:SafeBuild("opciones/" .. name, function() UI.optionsBuilders[name](p) end)
    end
  end

  f.currentTab = "config"
  self.optionsFrame = f
  UI.ApplyFontScale(f)
end

function UI.SelectOptionsTab(name)
  local f = REV.optionsFrame
  if not f then return end
  f.currentTab = name
  for _, tn in ipairs(OPTIONS_TABS) do
    local p, b = UI.optionsPanels[tn], f.tabButtons[tn]
    if tn == name then p:Show(); b:Disable() else p:Hide(); b:Enable() end
  end
  local p = UI.optionsPanels[name]
  if p and p.refresh then p.refresh() end
end

function REV:RefreshOptions()
  local f = self.optionsFrame
  if not (f and f:IsShown()) then return end
  local p = UI.optionsPanels[f.currentTab]
  if p and p.refresh then p.refresh() end
end

function REV:ShowOptions(tab)
  if not self.optionsFrame then self:SafeBuild("ventana de opciones", self.BuildOptions) end
  local f = self.optionsFrame
  if not f then return end
  f:Show()
  UI.SelectOptionsTab(tab or f.currentTab or "config")
end

function REV:ToggleOptions()
  local f = self.optionsFrame
  if not f then self:ShowOptions(); return end
  if f:IsShown() then f:Hide() else self:ShowOptions() end
end
