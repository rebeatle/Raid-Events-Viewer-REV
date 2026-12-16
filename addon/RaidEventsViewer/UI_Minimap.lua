-- UI_Minimap.lua — icono del minimapa (sin librerías externas)
local REV = REV

local RADIUS = 80

local function place(b, angle)
  local rad = math.rad(angle)
  b:ClearAllPoints()
  b:SetPoint("CENTER", Minimap, "CENTER", RADIUS * math.cos(rad), RADIUS * math.sin(rad))
end

local function showTip(self)
  local T = REV.T
  GameTooltip:SetOwner(self, "ANCHOR_LEFT")
  GameTooltip:AddLine("|cff33ccffRaid Events Viewer|r")
  GameTooltip:AddLine(REV:StatusText(), 1, 1, 1)
  local list = REV:GetUpcoming(false, 0, "", "")
  if list[1] then
    GameTooltip:AddLine(T("mm_next", REV.When(list[1].t) .. " " .. REV.Esc(REV.Truncate(list[1].title, 26))), 1, 0.82, 0)
  else
    GameTooltip:AddLine(T("mm_none"), 0.6, 0.6, 0.6)
  end
  local n, c, m = REV:CountUnseen()
  if n + c + m > 0 then GameTooltip:AddLine(T("chat_changes", n, c, m), 1, 0.82, 0, 1) end
  GameTooltip:AddLine(" ")
  GameTooltip:AddLine("|cffaaaaaa" .. T("mm_left") .. "|r")
  GameTooltip:AddLine("|cffaaaaaa" .. T("mm_right") .. "|r")
  GameTooltip:AddLine("|cffaaaaaa" .. T("mm_shift") .. "|r")
  GameTooltip:AddLine("|cff777777" .. T("mm_drag") .. "|r")
  GameTooltip:Show()
end

-- Menú del click derecho: las tres ventanas + utilidades.
function REV:ShowMinimapMenu()
  local T = REV.T
  local c = self.db.config
  local detailEv = self.detailId and self:FindEvent(self.detailId) or nil
  EasyMenu({
    { text = T("menu_main"), notCheckable = true, func = function() self:ShowMain() end },
    { text = T("menu_detail"), notCheckable = true, disabled = (detailEv == nil),
      func = function() if detailEv then self:ShowDetail(detailEv) end end },
    { text = T("menu_options"), notCheckable = true, func = function() self:ShowOptions() end },
    { text = " ", isTitle = true },
    { text = T("btn_reload"), notCheckable = true, func = function() ReloadUI() end },
    { text = T("menu_hudlock"), checked = c.hudLocked,
      func = function() c.hudLocked = not c.hudLocked; self:RefreshAll() end },
  }, self.minimapMenu, "cursor", 0, 0, "MENU")
end

function REV:BuildMinimap()
  local b = CreateFrame("Button", "REV_MinimapButton", Minimap)
  b:SetFrameStrata("MEDIUM"); b:SetFrameLevel(8)
  b:SetWidth(31); b:SetHeight(31)
  b:RegisterForClicks("LeftButtonUp", "RightButtonUp")
  b:RegisterForDrag("LeftButton")
  b:SetHighlightTexture("Interface\\Minimap\\UI-Minimap-ZoomButton-Highlight")

  local border = b:CreateTexture(nil, "OVERLAY")
  border:SetWidth(53); border:SetHeight(53)
  border:SetTexture("Interface\\Minimap\\MiniMap-TrackingBorder")
  border:SetPoint("TOPLEFT", b, "TOPLEFT", 0, 0)

  local icon = b:CreateTexture(nil, "BACKGROUND")
  icon:SetWidth(20); icon:SetHeight(20)
  icon:SetTexture(REV.ICONS.window)
  icon:SetPoint("CENTER", b, "CENTER", 1, 1)

  b.badge = b:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
  b.badge:SetPoint("BOTTOMRIGHT", b, "BOTTOMRIGHT", 2, 4)

  b:SetScript("OnClick", function(_, button)
    if button == "RightButton" then
      REV:ShowMinimapMenu()
    elseif IsShiftKeyDown() then
      ReloadUI()
    else
      REV:ToggleMain()
    end
  end)
  b:SetScript("OnEnter", showTip)
  b:SetScript("OnLeave", function() GameTooltip:Hide() end)
  b:SetScript("OnDragStart", function(self)
    self:SetScript("OnUpdate", function(s)
      local mx, my = Minimap:GetCenter()
      local cx, cy = GetCursorPosition()
      local scale = Minimap:GetEffectiveScale()
      cx, cy = cx / scale, cy / scale
      local angle = math.deg(math.atan2(cy - my, cx - mx))
      REV.db.config.minimapAngle = angle
      place(s, angle)
    end)
  end)
  b:SetScript("OnDragStop", function(self) self:SetScript("OnUpdate", nil) end)

  self.minimapMenu = CreateFrame("Frame", "REV_MinimapMenu", UIParent, "UIDropDownMenuTemplate")
  self.minimapButton = b
  self:UpdateMinimap()
end

function REV:UpdateMinimap()
  local b = self.minimapButton
  if not b then return end
  local c = self.db.config
  if c.minimapShow then b:Show() else b:Hide() end
  place(b, c.minimapAngle)
  local n, cc, m = self:CountUnseen()
  local total = n + cc + m
  b.badge:SetText(total > 0 and ("|cffff3333" .. total .. "|r") or "")
end
