-- UI_HUD.lua — HUD movible con las próximas raids
local REV = REV

local MAX_ROWS = 6
local ROW_H = 14

function REV:BuildHUD()
  local T = REV.T
  local f = CreateFrame("Button", "REV_HUD", UIParent)
  f:SetWidth(260); f:SetHeight(40)
  f:SetFrameStrata("MEDIUM")
  f:SetClampedToScreen(true); f:SetMovable(true); f:EnableMouse(true)
  f:RegisterForDrag("LeftButton"); f:RegisterForClicks("LeftButtonUp")
  f:SetBackdrop({
    bgFile = "Interface\\Tooltips\\UI-Tooltip-Background",
    edgeFile = "Interface\\Tooltips\\UI-Tooltip-Border",
    tile = true, tileSize = 16, edgeSize = 12,
    insets = { left = 3, right = 3, top = 3, bottom = 3 },
  })
  f:SetBackdropColor(0, 0, 0, 0.6)
  f:SetBackdropBorderColor(0.4, 0.4, 0.4, 0.8)

  local pos = self.db.hudPos
  if pos then
    f:SetPoint(pos.p, UIParent, pos.rp, pos.x, pos.y)
  else
    f:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 20, -220)
  end

  f:SetScript("OnDragStart", function(self)
    if not REV.db.config.hudLocked then self.moved = true; self:StartMoving() end
  end)
  f:SetScript("OnDragStop", function(self)
    self:StopMovingOrSizing()
    local p, _, rp, x, y = self:GetPoint()
    REV.db.hudPos = { p = p, rp = rp, x = x, y = y }
  end)
  f:SetScript("OnClick", function(self)
    if self.moved then self.moved = false; return end
    REV:ToggleMain()
  end)
  f:SetScript("OnEnter", function(self)
    GameTooltip:SetOwner(self, "ANCHOR_BOTTOM")
    GameTooltip:AddLine(T("hud_tip"), 1, 1, 1)
    GameTooltip:Show()
  end)
  f:SetScript("OnLeave", function() GameTooltip:Hide() end)

  f.title = f:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
  f.title:SetPoint("TOPLEFT", f, "TOPLEFT", 8, -6)
  f.title:SetText("Raids")
  f.age = f:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  f.age:SetPoint("TOPRIGHT", f, "TOPRIGHT", -8, -6)

  f.rows = {}
  for i = 1, MAX_ROWS + 1 do
    local fs = f:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    fs:SetPoint("TOPLEFT", f, "TOPLEFT", 8, -22 - (i - 1) * ROW_H)
    fs:SetWidth(244); fs:SetJustifyH("LEFT")
    f.rows[i] = fs
  end
  self.hud = f
end

function REV:UpdateHUD()
  local f, T = self.hud, REV.T
  if not f then return end
  local c = self.db.config
  if not c.hudShow then f:Hide(); return end
  f:Show()

  local st = self:GetStatus()
  if st.demo then
    f.age:SetText(T("status_demo"))
  elseif not st.hasData then
    f.age:SetText("|cffff4040" .. T("status_nodata") .. "|r")
  else
    local col = st.stale and "ff9933" or "888888"
    f.age:SetText("|cff" .. col .. REV.Ago(st.age) .. "|r")
  end

  local list = self:GetUpcoming(c.hudOnlyMine, 0, "", "")
  local rows = math.min(c.hudRows, MAX_ROWS)
  local n = math.min(rows, #list)
  local now = time()
  for i = 1, MAX_ROWS + 1 do f.rows[i]:SetText("") end
  if n == 0 then
    f.rows[1]:SetText("|cff888888" .. (st.hasData and T("hud_none") or T("hud_nodata")) .. "|r")
    n = 1
  else
    for i = 1, n do
      local e = list[i]
      local txt = "|cff" .. REV.Hex(e.t, now) .. REV.When(e.t, now) .. "|r " .. REV.Esc(REV.Truncate(e.title, 20))
      if e.me then txt = txt .. " |cff33ff66*|r" end
      if e.t - now < 86400 then txt = txt .. " |cff999999" .. REV.Until(e.t, now) .. "|r" end
      f.rows[i]:SetText(txt)
    end
  end

  local nn, cc, mm = self:CountUnseen()
  local lines = n
  if nn + cc + mm > 0 then
    lines = n + 1
    f.rows[lines]:SetText("|cffffd100" .. T("chat_changes", nn, cc, mm) .. "|r")
  end
  f:SetHeight(28 + lines * ROW_H)
end
