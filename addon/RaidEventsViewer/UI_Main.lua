-- UI_Main.lua — utilidades de interfaz compartidas y ventana principal (Raids / Cambios)
local REV = REV
local UI = REV.UI or {}
REV.UI = UI
UI.builders = {}            -- [tab] = function(panel)  (ventana principal)
UI.panels = {}
UI.optionsBuilders = {}     -- [tab] = function(panel)  (ventana de opciones)
UI.optionsPanels = {}

local MAIN_TABS = { "raids", "changes" }
local FRAME_W, FRAME_H = 560, 480

-------------------------------------------------------------------------------
-- Utilidades de interfaz
-------------------------------------------------------------------------------
function UI.MakeButton(parent, text, w, onClick)
  local b = CreateFrame("Button", nil, parent, "UIPanelButtonTemplate")
  b:SetWidth(w); b:SetHeight(22); b:SetText(text)
  b:SetScript("OnClick", onClick)
  return b
end

function UI.MakeCheck(parent, name, text, x, y, get, set)
  local cb = CreateFrame("CheckButton", name, parent, "UICheckButtonTemplate")
  cb:SetPoint("TOPLEFT", parent, "TOPLEFT", x, y)
  _G[name .. "Text"]:SetText(text)
  cb:SetScript("OnClick", function(self) set(self:GetChecked() and true or false) end)
  cb.refresh = function() cb:SetChecked(get()) end
  return cb
end

-- Boton que rota entre valores: "Etiqueta: valor". Solo para listas cortas y cerradas.
function UI.MakeCycle(parent, x, y, w, label, getValues, fmt, get, set)
  local b = CreateFrame("Button", nil, parent, "UIPanelButtonTemplate")
  b:SetWidth(w); b:SetHeight(22)
  b:SetPoint("TOPLEFT", parent, "TOPLEFT", x, y)
  b.refresh = function() b:SetText(label .. ": " .. fmt(get())) end
  b:SetScript("OnClick", function()
    local values, cur, idx = getValues(), get(), 1
    for i, v in ipairs(values) do
      if v == cur then idx = i; break end
    end
    set(values[(idx % #values) + 1])
    b.refresh()
  end)
  return b
end

-- Lista con scroll (FauxScrollFrame): filas reutilizadas, items entregados por getItems()
function UI.CreateList(parent, name, nRows, rowH, initRow, fillRow, getItems)
  local sf = CreateFrame("ScrollFrame", name .. "Scroll", parent, "FauxScrollFrameTemplate")
  sf:SetPoint("TOPLEFT", parent, "TOPLEFT", 0, 0)
  sf:SetPoint("BOTTOMRIGHT", parent, "BOTTOMRIGHT", -26, 0)
  local list = { sf = sf, rows = {} }
  for i = 1, nRows do
    local row = CreateFrame("Button", name .. "Row" .. i, parent)
    row:SetHeight(rowH)
    row:SetPoint("TOPLEFT", parent, "TOPLEFT", 0, -(i - 1) * rowH)
    row:SetPoint("RIGHT", parent, "RIGHT", -26, 0)
    initRow(row)
    list.rows[i] = row
  end
  function list:Update()
    local items = getItems()
    local n = #items
    FauxScrollFrame_Update(sf, n, nRows, rowH)
    local off = FauxScrollFrame_GetOffset(sf)
    for i = 1, nRows do
      local row, it = self.rows[i], items[i + off]
      if it then row:Show(); fillRow(row, it) else row:Hide(); row.ev = nil; row.it = nil end
    end
    return n
  end
  sf:SetScript("OnVerticalScroll", function(self, offset)
    FauxScrollFrame_OnVerticalScroll(self, offset, rowH, function() list:Update() end)
  end)
  parent:EnableMouseWheel(true)
  parent:SetScript("OnMouseWheel", function(_, delta)
    -- la plantilla crea la barra como <nombre del ScrollFrame>.."ScrollBar"
    local bar = _G[sf:GetName() .. "ScrollBar"]
    if bar then bar:SetValue(bar:GetValue() - delta * rowH * 2) end
  end)
  return list
end

function UI.RowText(row, x, w, justify)
  local fs = row:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  fs:SetPoint("LEFT", row, "LEFT", x, 0)
  fs:SetWidth(w); fs:SetJustifyH(justify or "LEFT")
  return fs
end

-- Ventana base (marco arrastrable, titulo, cierre, ESC). Las tres ventanas la usan.
function UI.MakeWindow(name, w, h, titleSuffix, dx, dy)
  local f = CreateFrame("Frame", name, UIParent)
  f:SetWidth(w); f:SetHeight(h)
  f:SetPoint("CENTER", UIParent, "CENTER", dx or 0, dy or 0)
  f:SetFrameStrata("DIALOG")
  f:SetMovable(true); f:EnableMouse(true); f:SetClampedToScreen(true)
  f:RegisterForDrag("LeftButton")
  f:SetScript("OnDragStart", f.StartMoving)
  f:SetScript("OnDragStop", f.StopMovingOrSizing)
  UI.ApplyWindowTheme(f)
  f:Hide()
  tinsert(UISpecialFrames, name)

  local title = f:CreateFontString(nil, "ARTWORK", "GameFontNormal")
  title:SetPoint("TOP", f, "TOP", 0, -16)
  title:SetText("Raid Events Viewer" .. (titleSuffix and (" " .. titleSuffix) or "") ..
    " |cff888888v" .. REV.version .. "|r")
  f.titleText = title

  local close = CreateFrame("Button", nil, f, "UIPanelCloseButton")
  close:SetPoint("TOPRIGHT", f, "TOPRIGHT", -6, -6)
  return f
end

-- Crea una pestana (boton + panel) dentro de una ventana.
function UI.MakeTabButton(frame, index, text, onClick)
  local b = UI.MakeButton(frame, text, 100, onClick)
  b:SetPoint("TOPLEFT", frame, "TOPLEFT", 16 + (index - 1) * 104, -38)
  return b
end

-------------------------------------------------------------------------------
-- Pestaña "Raids"
-------------------------------------------------------------------------------
local function raidItems()
  local c = REV.db.config
  local q = UI.searchBox and UI.searchBox:GetText() or ""
  return REV:GetUpcoming(c.filterMine, c.filterDays, c.filterServer, q)
end

local function showRaidTip(row)
  local e = row.ev
  if not e then return end
  local T, Esc = REV.T, REV.Esc
  GameTooltip:SetOwner(row, "ANCHOR_RIGHT")
  GameTooltip:AddLine(Esc(e.title), 1, 0.82, 0)
  GameTooltip:AddLine(Esc(e.server), 0.7, 0.7, 0.7)
  GameTooltip:AddDoubleLine(T("tip_when"), date("%d/%m/%Y %H:%M", e.t) .. " (" .. REV.Until(e.t) .. ")", 0.6, 0.6, 0.6, 1, 1, 1)
  if e.leader then GameTooltip:AddDoubleLine(T("tip_leader"), Esc(e.leader), 0.6, 0.6, 0.6, 1, 1, 1) end
  if e.signups then GameTooltip:AddDoubleLine(T("tip_signups"), tostring(e.signups), 0.6, 0.6, 0.6, 1, 1, 1) end
  GameTooltip:AddDoubleLine(T("tip_me"), e.me and T("yes") or T("no"), 0.6, 0.6, 0.6, 1, 1, 1)
  GameTooltip:AddLine(" ")
  GameTooltip:AddLine(T("tip_click_detail"), 0.5, 0.8, 1)
  GameTooltip:Show()
end

UI.builders.raids = function(panel)
  local T, c = REV.T, REV.db.config

  local area = CreateFrame("Frame", nil, panel)
  area:SetPoint("TOPLEFT", panel, "TOPLEFT", 0, -34)
  area:SetPoint("BOTTOMRIGHT", panel, "BOTTOMRIGHT", 0, 0)

  panel.empty = area:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
  panel.empty:SetPoint("TOPLEFT", area, "TOPLEFT", 20, -30)
  panel.empty:SetWidth(480); panel.empty:SetJustifyH("LEFT"); panel.empty:SetJustifyV("TOP")

  local function initRow(row)
    row:SetHighlightTexture("Interface\\QuestFrame\\UI-QuestTitleHighlight")
    row.when = UI.RowText(row, 6, 112)
    row.title = UI.RowText(row, 122, 196)
    row.server = UI.RowText(row, 322, 84)
    row.flags = UI.RowText(row, 410, 92, "RIGHT")
    -- Iconos de estado (derecha): estado a la derecha del todo, [Yo] a su izquierda.
    row.iconState = UI.MakeIcon(row, 12, REV.ICONS.flagNew)
    row.iconState:SetPoint("RIGHT", row, "RIGHT", -2, 0)
    row.iconMe = UI.MakeIcon(row, 12, REV.ICONS.flagMe)
    row.iconMe:SetPoint("RIGHT", row, "RIGHT", -18, 0)
    row:SetScript("OnEnter", showRaidTip)
    row:SetScript("OnLeave", function() GameTooltip:Hide() end)
    row:SetScript("OnClick", function(self)
      if self.ev then REV:ShowDetail(self.ev) end
    end)
  end
  local function fillRow(row, e)
    local now = time()
    local icons = REV.db.config.showIcons
    row.ev = e
    row.when:SetText("|cff" .. REV.Hex(e.t, now) .. REV.When(e.t, now) .. "|r")
    row.title:SetText(REV.Esc(REV.Truncate(e.title, 34)))
    row.server:SetText("|cffaaaaaa" .. REV.Esc(REV.Truncate(e.server, 16)) .. "|r")
    local ch = REV.changeById and REV.changeById[e.id]
    if icons then
      local tex = (ch == "new" and REV.ICONS.flagNew) or (ch == "moved" and REV.ICONS.flagMoved) or nil
      if tex then row.iconState:SetTexture(tex); row.iconState:Show() else row.iconState:Hide() end
      if e.me then row.iconMe:Show() else row.iconMe:Hide() end
      row.flags:SetText("")
    else
      row.iconState:Hide(); row.iconMe:Hide()
      local f = ""
      if e.me then f = f .. "|cff33ff66" .. T("flag_me") .. "|r " end
      if ch == "new" then f = f .. "|cff33ccff" .. T("flag_new") .. "|r"
      elseif ch == "moved" then f = f .. "|cffffd100" .. T("flag_moved") .. "|r" end
      row.flags:SetText(f)
    end
  end

  local list = UI.CreateList(area, "REV_RaidList", 15, 22, initRow, fillRow, raidItems)
  panel.list = list

  local sb = CreateFrame("EditBox", "REV_SearchBox", panel, "InputBoxTemplate")
  sb:SetWidth(96); sb:SetHeight(20); sb:SetPoint("TOPLEFT", panel, "TOPLEFT", 12, -6)
  sb:SetAutoFocus(false); sb:SetMaxLetters(30)
  sb:SetScript("OnTextChanged", function() if panel.refresh then panel.refresh() end end)
  sb:SetScript("OnEscapePressed", function(self) self:ClearFocus() end)
  sb:SetScript("OnEnterPressed", function(self) self:ClearFocus() end)
  UI.searchBox = sb

  -- Periodo: ciclo corto y cerrado (4 valores), el boton comunica el estado actual.
  panel.periodBtn = UI.MakeCycle(panel, 122, -4, 118, T("filter_period"),
    function() return { 7, 14, 30, 0 } end,
    function(v) return v == 0 and T("period_all") or T("period_days", v) end,
    function() return c.filterDays end,
    function(v) c.filterDays = v; panel.refresh() end)

  -- Servidor: menu desplegable con todos los servidores (no escala como ciclo).
  local function serverText()
    return c.filterServer == "" and T("server_all") or REV.Truncate(c.filterServer, 16)
  end
  local dd = CreateFrame("Frame", "REV_ServerMenu", panel, "UIDropDownMenuTemplate")
  dd:SetPoint("TOPLEFT", panel, "TOPLEFT", 246, -2)
  UIDropDownMenu_SetWidth(dd, 100)
  local function initServerMenu(_, level)
    local info = UIDropDownMenu_CreateInfo()
    info.text = T("filter_server"); info.isTitle = true; info.notCheckable = true
    UIDropDownMenu_AddButton(info, level)
    info = UIDropDownMenu_CreateInfo()
    info.text = T("server_all"); info.value = ""; info.checked = (c.filterServer == "")
    info.func = function()
      c.filterServer = ""
      UIDropDownMenu_SetSelectedValue(dd, "")
      UIDropDownMenu_SetText(dd, serverText())
      panel.refresh()
    end
    UIDropDownMenu_AddButton(info, level)
    for _, s in ipairs(REV:ServerList()) do
      if s ~= "" then
        info = UIDropDownMenu_CreateInfo()
        info.text = REV.Esc(REV.Truncate(s, 60)); info.value = s; info.checked = (c.filterServer == s)
        info.func = function()
          -- toggle: volver a elegir el servidor activo quita el filtro
          c.filterServer = (c.filterServer == s) and "" or s
          UIDropDownMenu_SetSelectedValue(dd, c.filterServer)
          UIDropDownMenu_SetText(dd, serverText())
          panel.refresh()
        end
        UIDropDownMenu_AddButton(info, level)
      end
    end
  end
  UIDropDownMenu_Initialize(dd, initServerMenu)
  UIDropDownMenu_SetSelectedValue(dd, "")
  UIDropDownMenu_SetText(dd, serverText())
  panel.serverMenu = dd

  panel.mineCheck = UI.MakeCheck(panel, "REV_MineCheck", T("filter_mine"), 400, 2,
    function() return c.filterMine end,
    function(v) c.filterMine = v; panel.refresh() end)

  panel.refresh = function()
    -- el menú se rearma para reflejar los servidores del Data.lua vigente
    UIDropDownMenu_Initialize(dd, initServerMenu)
    -- si el servidor filtrado ya no existe en los datos, vuelve a "Todos"
    local known = false
    for _, s in ipairs(REV:ServerList()) do
      if s == c.filterServer then known = true; break end
    end
    if not known then
      c.filterServer = ""
      UIDropDownMenu_SetSelectedValue(dd, "")
    end
    UIDropDownMenu_SetText(dd, serverText())
    panel.periodBtn.refresh(); panel.mineCheck.refresh()
    local n = list:Update()
    if n == 0 then
      if REV:GetStatus().hasData or REV.demoMode then
        panel.empty:SetText(T("empty_filter"))
      else
        local path = (c.addonPath ~= "") and c.addonPath or T("path_unset")
        panel.empty:SetText(T("empty_nodata", path))
      end
      panel.empty:Show()
    else
      panel.empty:Hide()
    end
  end
end

-------------------------------------------------------------------------------
-- Pestaña "Cambios"
-------------------------------------------------------------------------------
local KIND = { new = { "flag_new", "33ccff" }, cancel = { "flag_cancel", "ff5555" }, moved = { "flag_moved", "ffd100" } }

UI.builders.changes = function(panel)
  local T = REV.T
  local b1 = UI.MakeButton(panel, T("btn_markseen"), 140, function() REV:MarkChangesSeen() end)
  b1:SetPoint("TOPLEFT", panel, "TOPLEFT", 6, -4)
  local b2 = UI.MakeButton(panel, T("btn_clearchanges"), 140, function()
    wipe(REV.db.changes); REV:RebuildChangeIndex(); REV:RefreshAll()
  end)
  b2:SetPoint("LEFT", b1, "RIGHT", 6, 0)

  panel.empty = panel:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
  panel.empty:SetPoint("TOPLEFT", panel, "TOPLEFT", 20, -60)
  panel.empty:SetText(T("changes_empty"))

  local area = CreateFrame("Frame", nil, panel)
  area:SetPoint("TOPLEFT", panel, "TOPLEFT", 0, -34)
  area:SetPoint("BOTTOMRIGHT", panel, "BOTTOMRIGHT", 0, 0)

  local function items()
    local out, src = {}, REV.db.changes
    for i = #src, 1, -1 do out[#out + 1] = src[i] end
    return out
  end
  local function initRow(row)
    row:SetHighlightTexture("Interface\\QuestFrame\\UI-QuestTitleHighlight")
    row.kind = UI.RowText(row, 6, 80)
    row.title = UI.RowText(row, 90, 200)
    row.server = UI.RowText(row, 294, 100)
    row.when = UI.RowText(row, 398, 106, "RIGHT")
    row:SetScript("OnClick", function(self)
      if self.it and self.it.kind ~= "cancel" then
        local ev = REV:FindEvent(self.it.id)
        if ev then REV:ShowDetail(ev) end
      end
    end)
  end
  local function fillRow(row, it)
    local k = KIND[it.kind] or KIND.moved
    row.it = it
    row.kind:SetText("|cff" .. k[2] .. T(k[1]) .. "|r")
    row.title:SetText(REV.Esc(REV.Truncate(it.title, 30)))
    row.server:SetText("|cffaaaaaa" .. REV.Esc(REV.Truncate(it.server, 16)) .. "|r")
    if it.kind == "moved" and it.oldT then
      row.when:SetText(date("%d/%m %H:%M", it.oldT) .. " > " .. date("%d/%m %H:%M", it.t))
    else
      row.when:SetText(date("%d/%m %H:%M", it.t))
    end
    row:SetAlpha(it.seen and 0.55 or 1)
  end
  panel.list = UI.CreateList(area, "REV_ChangeList", 15, 22, initRow, fillRow, items)
  panel.refresh = function()
    local n = panel.list:Update()
    if n == 0 then panel.empty:Show() else panel.empty:Hide() end
  end
end

-------------------------------------------------------------------------------
-- Ventana principal
-------------------------------------------------------------------------------
function REV:BuildMain()
  local T = REV.T
  local f = UI.MakeWindow("REV_MainFrame", FRAME_W, FRAME_H)

  f.tabButtons = {}
  for i, name in ipairs(MAIN_TABS) do
    f.tabButtons[name] = UI.MakeTabButton(f, i, T("tab_" .. name), function() UI.SelectTab(name) end)
  end

  for _, name in ipairs(MAIN_TABS) do
    local p = CreateFrame("Frame", nil, f)
    p:SetPoint("TOPLEFT", f, "TOPLEFT", 16, -66)
    p:SetPoint("BOTTOMRIGHT", f, "BOTTOMRIGHT", -16, 46)
    p:Hide()
    UI.panels[name] = p
    if UI.builders[name] then
      REV:SafeBuild("pestaña " .. name, function() UI.builders[name](p) end)
    end
  end

  f.status = f:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  f.status:SetPoint("BOTTOMLEFT", f, "BOTTOMLEFT", 20, 24)
  f.status:SetWidth(340); f.status:SetJustifyH("LEFT")

  local opts = UI.MakeButton(f, T("btn_options"), 90, function() REV:ShowOptions() end)
  opts:SetPoint("BOTTOMRIGHT", f, "BOTTOMRIGHT", -166, 16)

  local reload = UI.MakeButton(f, T("btn_reload"), 140, function() ReloadUI() end)
  reload:SetPoint("BOTTOMRIGHT", f, "BOTTOMRIGHT", -18, 16)
  local reloadIcon = UI.MakeIcon(reload, 14, REV.ICONS.reload)
  reloadIcon:SetPoint("LEFT", reload, "LEFT", 8, 0)
  reload:SetScript("OnEnter", function(self)
    GameTooltip:SetOwner(self, "ANCHOR_TOP")
    GameTooltip:AddLine(T("btn_reload_tip"), 1, 1, 1, 1)
    GameTooltip:Show()
  end)
  reload:SetScript("OnLeave", function() GameTooltip:Hide() end)

  f.currentTab = "raids"
  self.mainFrame = f
  UI.ApplyFontScale(f)
end

function UI.SelectTab(name)
  local f = REV.mainFrame
  if not f then return end
  f.currentTab = name
  for _, tn in ipairs(MAIN_TABS) do
    local p, b = UI.panels[tn], f.tabButtons[tn]
    if tn == name then p:Show(); b:Disable() else p:Hide(); b:Enable() end
  end
  local p = UI.panels[name]
  if p and p.refresh then p.refresh() end
  REV:RefreshMainStatus()
end

function REV:RefreshMainStatus()
  local f = self.mainFrame
  if f and f.status then f.status:SetText(self:StatusText()) end
end

function REV:RefreshMain()
  local f = self.mainFrame
  if not (f and f:IsShown()) then return end
  local p = UI.panels[f.currentTab]
  if p and p.refresh then p.refresh() end
  self:RefreshMainStatus()
end

function REV:ShowMain(tab)
  local f = self.mainFrame
  if not f then return end
  f:Show()
  UI.SelectTab(tab or f.currentTab or "raids")
end

function REV:ToggleMain()
  local f = self.mainFrame
  if not f then return end
  if f:IsShown() then f:Hide() else self:ShowMain() end
end
