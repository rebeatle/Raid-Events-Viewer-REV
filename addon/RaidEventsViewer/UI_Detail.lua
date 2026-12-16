-- UI_Detail.lua — ventana de detalle de una raid (descripción + roster agrupado)
local REV = REV
local UI = REV.UI

local FRAME_W, FRAME_H = 520, 600
local ROW_H, N_ROWS = 18, 15

local ROLE_ORDER = { "Tanks", "Healers", "Melee", "Ranged", "Other" }
local STATE_ORDER = { "tentative", "late", "bench", "absence", "other" }

local function groupSort(a, b)
  local pa, pb = a.position or 9999, b.position or 9999
  if pa ~= pb then return pa < pb end
  return a.name < b.name
end

local function classColor(token)
  local col = token and RAID_CLASS_COLORS and RAID_CLASS_COLORS[token]
  if col and col.colorStr then return col.colorStr end
  return nil
end

-- Arma la secuencia plana de filas (encabezados + anotados) que consume la lista.
function REV.BuildRosterLines(detail)
  local lines = {}
  if not (detail and detail.roster) then return lines end
  local byRole, specials = {}, {}
  for _, s in ipairs(detail.roster) do
    if s.status == "primary" then
      local role = s.role
      local known = false
      for _, r in ipairs(ROLE_ORDER) do
        if r == role then known = true; break end
      end
      role = known and role or "Other"
      byRole[role] = byRole[role] or {}
      table.insert(byRole[role], s)
    else
      local st = s.status
      local known = false
      for _, k in ipairs(STATE_ORDER) do
        if k == st then known = true; break end
      end
      st = known and st or "other"
      specials[st] = specials[st] or {}
      table.insert(specials[st], s)
    end
  end
  for _, role in ipairs(ROLE_ORDER) do
    local g = byRole[role]
    if g and #g > 0 then
      table.sort(g, groupSort)
      lines[#lines + 1] = { header = REV.T("role_" .. role:lower()) .. " (" .. #g .. ")", role = role }
      for _, s in ipairs(g) do lines[#lines + 1] = { entry = s } end
    end
  end
  for _, st in ipairs(STATE_ORDER) do
    local g = specials[st]
    if g and #g > 0 then
      table.sort(g, groupSort)
      lines[#lines + 1] = { header = REV.T("state_" .. st) .. " (" .. #g .. ")" }
      for _, s in ipairs(g) do lines[#lines + 1] = { entry = s } end
    end
  end
  return lines
end

local function countStatus(detail)
  local primary, special = 0, 0
  for _, s in ipairs((detail and detail.roster) or {}) do
    if s.status == "primary" then primary = primary + 1 else special = special + 1 end
  end
  return primary, special
end

-------------------------------------------------------------------------------
-- Construcción
-------------------------------------------------------------------------------
function REV:BuildDetail()
  local T = REV.T
  local f = UI.MakeWindow("REV_DetailFrame", FRAME_W, FRAME_H, "|cff888888— " .. T("win_detail") .. "|r")

  f.titleIcon = UI.MakeIcon(f, 16, REV.ICONS.window)
  f.titleIcon:SetPoint("TOPLEFT", f, "TOPLEFT", 24, -46)

  f.raidTitle = f:CreateFontString(nil, "OVERLAY", "GameFontNormal")
  f.raidTitle:SetPoint("TOPLEFT", f, "TOPLEFT", 46, -44)
  f.raidTitle:SetWidth(352); f.raidTitle:SetJustifyH("LEFT")

  f.meBadge = f:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
  f.meBadge:SetPoint("LEFT", f.raidTitle, "RIGHT", 6, 0)

  f.meta1 = f:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  f.meta1:SetPoint("TOPLEFT", f, "TOPLEFT", 24, -66)
  f.meta1:SetWidth(460); f.meta1:SetJustifyH("LEFT")

  f.meta2 = f:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  f.meta2:SetPoint("TOPLEFT", f, "TOPLEFT", 24, -82)
  f.meta2:SetWidth(460); f.meta2:SetJustifyH("LEFT")

  f.updated = f:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  f.updated:SetPoint("TOPLEFT", f, "TOPLEFT", 24, -98)
  f.updated:SetWidth(460); f.updated:SetJustifyH("LEFT")

  f.descLabel = f:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
  f.descLabel:SetPoint("TOPLEFT", f, "TOPLEFT", 24, -120)
  f.descLabel:SetText(T("detail_description"))

  f.desc = f:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  f.desc:SetPoint("TOPLEFT", f, "TOPLEFT", 24, -136)
  f.desc:SetWidth(470); f.desc:SetHeight(84)
  f.desc:SetJustifyH("LEFT"); f.desc:SetJustifyV("TOP")

  f.rosterLabel = f:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
  f.rosterLabel:SetPoint("TOPLEFT", f, "TOPLEFT", 24, -228)
  f.rosterLabel:SetText(T("detail_roster"))

  f.totals = f:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  f.totals:SetPoint("TOPRIGHT", f, "TOPRIGHT", -30, -228)
  f.totals:SetJustifyH("RIGHT")

  f.empty = f:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
  f.empty:SetPoint("TOPLEFT", f, "TOPLEFT", 24, -228)
  f.empty:SetWidth(460); f.empty:SetJustifyH("LEFT"); f.empty:SetJustifyV("TOP")
  f.empty:Hide()

  local area = CreateFrame("Frame", nil, f)
  area:SetPoint("TOPLEFT", f, "TOPLEFT", 20, -246)
  area:SetPoint("BOTTOMRIGHT", f, "BOTTOMRIGHT", -20, 48)

  local function initRow(row)
    row.icon = UI.MakeIcon(row, 14, REV.ICONS.classIcon)
    row.icon:SetPoint("LEFT", row, "LEFT", 4, 0)
    row.icon:Hide()
    row.name = UI.RowText(row, 22, 180)
    row.spec = UI.RowText(row, 208, 140)
    row.note = UI.RowText(row, 352, 100)
  end
  local function setRowIcon(row, texture, coords, show)
    if show and texture and coords then
      row.icon:SetTexture(texture)
      row.icon:SetTexCoord(coords[1], coords[2], coords[3], coords[4])
      row.icon:Show()
    else
      row.icon:Hide()
    end
  end
  local function fillRow(row, it)
    local icons = REV.db.config.showIcons
    if it.header then
      row.name:SetText("|cffffd100" .. it.header .. "|r")
      row.spec:SetText("")
      row.note:SetText("")
      local a, b, c, d
      if icons and it.role then a, b, c, d = UI.RoleTcoords(it.role) end
      setRowIcon(row, REV.ICONS.roleIcon, a and { a, b, c, d } or nil, icons and it.role)
    else
      local e = it.entry
      -- "DK", "Death Knight" o "unholy_DPS" no son clases canónicas: se resuelven
      -- con el diccionario y, si no alcanza, se usa el rol como icono de respaldo.
      local cls = UI.ClassToken(e["class"]) or UI.ClassFromSpec(e.spec)
      local col = classColor(cls)
      local nm = REV.Esc(e.name)
      row.name:SetText(col and ("|cff" .. col .. nm .. "|r") or nm)
      local sub = UI.FormatSpec(e.spec)
      if sub == "" then sub = UI.ClassName(cls) or e["class"] or "" end
      row.spec:SetText("|cffaaaaaa" .. REV.Esc(sub) .. "|r")
      row.note:SetText("|cff888888" .. REV.Esc(REV.Truncate(e.note, 26)) .. "|r")
      local a, b, c, d, texture
      if icons then
        if cls then
          texture = REV.ICONS.classIcon
          a, b, c, d = UI.ClassTcoords(cls)
        else
          texture = REV.ICONS.roleIcon
          a, b, c, d = UI.RoleTcoords(e.role)
        end
      end
      setRowIcon(row, texture, a and { a, b, c, d } or nil, icons and texture)
    end
  end

  f.list = UI.CreateList(area, "REV_RosterList", N_ROWS, ROW_H, initRow, fillRow,
    function() return f.lines or {} end)

  f.copy = UI.MakeButton(f, T("detail_copy"), 150, function()
    if f.current and f.current.url then StaticPopup_Show("REV_COPY_URL", nil, nil, f.current.url) end
  end)
  f.copy:SetPoint("BOTTOMLEFT", f, "BOTTOMLEFT", 24, 16)
  f.copyIcon = UI.MakeIcon(f.copy, 14, REV.ICONS.copy)
  f.copyIcon:SetPoint("LEFT", f.copy, "LEFT", 8, 0)

  StaticPopupDialogs["REV_COPY_URL"] = {
    text = T("popup_url"), button1 = CLOSE, hasEditBox = 1, maxLetters = 300, editBoxWidth = 330,
    timeout = 0, whileDead = 1, hideOnEscape = 1,
    OnShow = function(self, data)
      local eb = self.editBox or _G[self:GetName() .. "EditBox"]
      eb:SetText(data or ""); eb:HighlightText(); eb:SetFocus()
    end,
    EditBoxOnEscapePressed = function(self) self:GetParent():Hide() end,
  }

  -- Click fuera de la ventana = cerrar
  local modal = CreateFrame("Button", "REV_DetailModal", UIParent)
  modal:SetAllPoints(UIParent)
  modal:SetFrameStrata("MEDIUM")
  modal:EnableMouse(true)
  modal:Hide()
  modal:SetScript("OnClick", function() f:Hide() end)
  f.modal = modal

  f:SetScript("OnHide", function(self)
    if self.modal then self.modal:Hide() end
  end)

  self.detailFrame = f
  UI.ApplyFontScale(f)
  return f
end

-------------------------------------------------------------------------------
-- Contenido
-------------------------------------------------------------------------------
function REV:RenderDetail(ev)
  local f, T = self.detailFrame, REV.T
  if not f then return end
  f.current = ev

  f.raidTitle:SetText(REV.Esc(REV.Truncate(ev.title, 52)))
  f.meBadge:SetText(ev.me and ("|cff33ff66" .. T("flag_me") .. "|r") or "")

  local meta = REV.Esc(ev.server) .. " · " .. REV.When(ev.t)
  f.meta1:SetText("|cffcccccc" .. meta .. "|r")

  local parts = {}
  if ev.leader then parts[#parts + 1] = T("tip_leader") .. ": " .. REV.Esc(ev.leader) end
  if ev.signups then parts[#parts + 1] = T("tip_signups") .. ": " .. tostring(ev.signups) end
  f.meta2:SetText("|cffaaaaaa" .. table.concat(parts, " · ") .. "|r")

  local d = ev.detail
  if d and d.detailAt then
    f.updated:SetText("|cff777777" .. T("detail_updated", REV.Ago(math.max(0, time() - d.detailAt))) .. "|r")
    f.updated:Show()
  else
    f.updated:Hide()
  end

  local hasDesc = d and d.description
  if hasDesc then f.descLabel:Show(); f.desc:Show(); f.desc:SetText(REV.Esc(d.description))
  else f.descLabel:Hide(); f.desc:Hide() end

  if not d then
    -- Exportación sin detalle para esta raid
    f.rosterLabel:Hide(); f.totals:Hide()
    f.list.sf:Hide()
    for _, row in ipairs(f.list.rows) do row:Hide() end
    f.empty:SetText("|cffffd100" .. T("detail_nodetail") .. "|r")
    f.empty:Show()
  else
    f.lines = REV.BuildRosterLines(d)
    if #f.lines == 0 then
      f.rosterLabel:Hide(); f.totals:Hide()
      f.list.sf:Hide()
      for _, row in ipairs(f.list.rows) do row:Hide() end
      f.empty:SetText(T("detail_noroster"))
      f.empty:Show()
    else
      local primary, special = countStatus(d)
      f.rosterLabel:SetText(T("detail_roster") .. " (" .. primary .. ")")
      f.totals:SetText(T("detail_totals", primary, special))
      f.rosterLabel:Show(); f.totals:Show()
      f.list.sf:Show()
      f.empty:Hide()
      f.list:Update()
    end
  end

  if ev.url then f.copy:Show() else f.copy:Hide() end
end

function REV:ShowDetail(ev)
  if type(ev) ~= "table" then return end
  if not self.detailFrame then self:SafeBuild("ventana de detalle", self.BuildDetail) end
  local f = self.detailFrame
  if not f then return end
  self.detailId = ev.id
  self:RenderDetail(ev)
  f.modal:Show()
  f:Show()
end

-- Tras un /reload o un cambio de datos: si la raid sigue existiendo, se re-renderiza.
function REV:RefreshDetail()
  local f = self.detailFrame
  if not (f and f:IsShown()) or not self.detailId then return end
  local ev = self:FindEvent(self.detailId)
  if ev then self:RenderDetail(ev) else f:Hide() end
end

function REV:CloseDetail()
  if self.detailFrame then self.detailFrame:Hide() end
end
