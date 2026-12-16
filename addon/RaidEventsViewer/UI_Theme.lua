-- UI_Theme.lua — texturas del cliente, temas de fondo, iconos y tamaño de texto
-- Todas las rutas de texturas viven en REV.ICONS: si alguna no existe en el
-- cliente, se corrige en un solo lugar y no hay que tocar el resto de la interfaz.
local REV = REV
local UI = REV.UI or {}
REV.UI = UI

-------------------------------------------------------------------------------
-- Texturas (3.3.5a)
-------------------------------------------------------------------------------
REV.ICONS = {
  -- sprites de clase y rol: se recortan con SetTexCoord
  classIcon  = "Interface\\TargetingFrame\\UI-Classes-Circles",
  roleIcon   = "Interface\\LFGFrame\\UI-LFG-ICON-ROLES",
  -- etiquetas de la lista (estrella = nueva, reloj = movida, X = cancelada, check = [Yo])
  flagNew    = "Interface\\Common\\ReputationStar",
  flagMoved  = "Interface\\Icons\\INV_Misc_PocketWatch_01",
  flagMe     = "Interface\\RAIDFRAME\\ReadyCheck-Ready",
  -- ventanas y botones
  window     = "Interface\\Icons\\INV_Misc_Book_09",
  copy       = "Interface\\Icons\\INV_Scroll_11",
  gear       = "Interface\\Icons\\Trade_Engineering",
  reload     = "Interface\\Buttons\\UI-SpellbookIcon-NextPage-Up",
  -- fondos de ventana
  bgParchment = "Interface\\DialogFrame\\UI-DialogBox-Background",
  bgDark      = "Interface\\DialogFrame\\UI-DialogBox-Background-Dark",
  bgSolid     = "Interface\\Buttons\\WHITE8X8",
}

-- Respaldo de recortes por si el cliente no expone los helpers de Blizzard.
-- CLASS_ICON_TCOORDS y GetTexCoordsForRole existen en 3.3.5a; esto solo cubre
-- el arnés de pruebas y una eventual ausencia.
REV.ICONS.classTcoords = {
  WARRIOR = { 0, 0.25, 0, 0.25 }, MAGE = { 0.25, 0.5, 0, 0.25 },
  ROGUE = { 0.5, 0.75, 0, 0.25 }, DRUID = { 0.75, 1, 0, 0.25 },
  HUNTER = { 0, 0.25, 0.25, 0.5 }, SHAMAN = { 0.25, 0.5, 0.25, 0.5 },
  PRIEST = { 0.5, 0.75, 0.25, 0.5 }, WARLOCK = { 0.75, 1, 0.25, 0.5 },
  PALADIN = { 0, 0.25, 0.5, 0.75 }, DEATHKNIGHT = { 0.25, 0.5, 0.5, 0.75 },
}
REV.ICONS.roleTcoords = {
  TANK = { 0, 0.25, 0, 1 }, HEALER = { 0.25, 0.5, 0, 1 }, DAMAGER = { 0.5, 0.75, 0, 1 },
}

-------------------------------------------------------------------------------
-- Clases y specs: los datos de Raid Helper no usan nombres canónicos.
-- Casos reales en Data.lua: class = "DK" (Death Knight), class = "Tank" (es un
-- rol, no una clase), class = "bumty" (basura del anotado) y specs con prefijo
-- y sufijos de la extensión ("RH_hunter_marksman", "Unholy_DPS").
-------------------------------------------------------------------------------
local CLASS_CANON = {
  WARRIOR = true, PALADIN = true, HUNTER = true, ROGUE = true, PRIEST = true,
  DEATHKNIGHT = true, SHAMAN = true, MAGE = true, WARLOCK = true, DRUID = true,
}
-- Alias conocidos -> token de clase (las claves ya vienen sin espacios ni signos).
REV.CLASS_ALIASES = {
  DK = "DEATHKNIGHT",
  CABALLERODELAMUERTE = "DEATHKNIGHT",
}
local CLASS_LABEL = {
  WARRIOR = "Warrior", PALADIN = "Paladin", HUNTER = "Hunter", ROGUE = "Rogue",
  PRIEST = "Priest", DEATHKNIGHT = "Death Knight", SHAMAN = "Shaman", MAGE = "Mage",
  WARLOCK = "Warlock", DRUID = "Druid",
}

-- Solo specs inequívocos. Quedan fuera a propósito "Protection" y "Protection1"
-- (Paladin o Warrior según el caso): es peor un icono de clase equivocado que el
-- icono de rol, que nunca miente.
REV.SPEC_CLASS = {
  BLOOD_TANK = "DEATHKNIGHT", FROST_DPS = "DEATHKNIGHT",
  FROST_TANK = "DEATHKNIGHT", UNHOLY_DPS = "DEATHKNIGHT",
  BALANCE = "DRUID", FERAL = "DRUID", GUARDIAN = "DRUID", RESTORATION = "DRUID",
  BEASTMASTERY = "HUNTER", MARKSMANSHIP = "HUNTER", SURVIVAL = "HUNTER",
  HUNTER_BEASTMASTERY = "HUNTER", HUNTER_MARKSMAN = "HUNTER",
  HUNTER_MARKSMANSHIP = "HUNTER", HUNTER_SURVIVAL = "HUNTER",
  DISCIPLINE = "PRIEST", HOLY = "PRIEST", SHADOW = "PRIEST", SMITE = "PRIEST",
  PRIEST_DISCIPLINE = "PRIEST", PRIEST_HOLY = "PRIEST", PRIEST_SHADOW = "PRIEST",
  HOLY1 = "PALADIN", RETRIBUTION = "PALADIN",
  PALADIN_HOLY = "PALADIN", PALADIN_PROTECTION = "PALADIN", PALADIN_RETRIBUTION = "PALADIN",
  ELEMENTAL = "SHAMAN", ENHANCEMENT = "SHAMAN", RESTORATION1 = "SHAMAN",
  SHAMAN_ELEMENTAL = "SHAMAN", SHAMAN_ENHANCEMENT = "SHAMAN", SHAMAN_RESTORATION = "SHAMAN",
  ARCANE = "MAGE", FIRE = "MAGE", FROST = "MAGE",
  MAGE_ARCANE = "MAGE", MAGE_FIRE = "MAGE", MAGE_FROST = "MAGE",
  ARMS = "WARRIOR", FURY = "WARRIOR", WARRIOR_ARMS = "WARRIOR", WARRIOR_FURY = "WARRIOR",
  AFFLICTION = "WARLOCK", DEMONOLOGY = "WARLOCK", DESTRUCTION = "WARLOCK",
  WARLOCK_AFFLICTION = "WARLOCK", WARLOCK_DEMONOLOGY = "WARLOCK", WARLOCK_DESTRUCTION = "WARLOCK",
  ASSASSINATION = "ROGUE", COMBAT = "ROGUE", SUBTLETY = "ROGUE",
  ROGUE_ASSASSINATION = "ROGUE", ROGUE_COMBAT = "ROGUE", ROGUE_SUBTLETY = "ROGUE",
}

-- "death knight", "death_knight", "DeathKnight", "DK" -> "DEATHKNIGHT"; basura -> nil.
function UI.ClassToken(class)
  if type(class) ~= "string" then return nil end
  local key = class:upper():gsub("[%s_%-%./]", "")
  if key == "" then return nil end
  local alias = REV.CLASS_ALIASES[key]
  if alias then return alias end
  if CLASS_CANON[key] then return key end
  return nil
end

-- "RH_hunter_marksman" -> "HUNTER_MARKSMAN"; "Unholy_DPS" -> "UNHOLY_DPS".
function UI.SpecKey(spec)
  if type(spec) ~= "string" then return nil end
  local key = spec:upper():gsub("^%s*RH_", ""):gsub("[%s_%-%./]+", "_")
  key = key:gsub("^_+", ""):gsub("_+$", "")
  if key == "" then return nil end
  return key
end

function UI.ClassFromSpec(spec)
  local key = UI.SpecKey(spec)
  return key and REV.SPEC_CLASS[key] or nil
end

-- Nombre legible de la clase ("DEATHKNIGHT" -> "Death Knight").
function UI.ClassName(token)
  return token and CLASS_LABEL[token] or nil
end

-- Texto de spec para mostrar: quita el prefijo RH_, cambia "_" por espacio y
-- respeta siglas ("RH_paladin_protection" -> "Paladin Protection").
local SPEC_ACRONYMS = { DPS = true, TANK = true, HEALER = true, PVP = true, PVE = true, RH = true }

function UI.FormatSpec(spec)
  local s = tostring(spec or ""):gsub("^%s*[Rr][Hh]_", "")
  s = s:gsub("[_%-]+", " "):gsub("%s+", " ")
  s = s:gsub("^%s+", ""):gsub("%s+$", "")
  if s == "" then return "" end
  s = s:gsub("(%S+)", function(w)
    local up = w:upper()
    if SPEC_ACRONYMS[up] then return up end
    return up:sub(1, 1) .. w:sub(2):lower()
  end)
  return s
end

-------------------------------------------------------------------------------
-- Recortes de clase y rol
-------------------------------------------------------------------------------
function UI.ClassTcoords(class)
  local token = UI.ClassToken(class) or (type(class) == "string" and class:upper() or nil)
  if not token then return nil end
  local t
  if CLASS_ICON_TCOORDS then t = CLASS_ICON_TCOORDS[token] end
  if not t then t = REV.ICONS.classTcoords[token] end
  if t then return t[1], t[2], t[3], t[4] end
  return nil
end

local ROLE_KEY = { Tanks = "TANK", Healers = "HEALER", Melee = "DAMAGER", Ranged = "DAMAGER" }

function UI.RoleTcoords(role)
  local key = ROLE_KEY[role]
  if not key then return nil end
  if GetTexCoordsForRole then
    local a, b, c, d = GetTexCoordsForRole(key)
    if a then return a, b, c, d end
  end
  local t = REV.ICONS.roleTcoords[key]
  if t then return t[1], t[2], t[3], t[4] end
  return nil
end

-------------------------------------------------------------------------------
-- Temas
-------------------------------------------------------------------------------
REV.THEMES = {
  parchment = { bg = REV.ICONS.bgParchment, tint = { 1, 1, 1 } },
  dark      = { bg = REV.ICONS.bgDark,      tint = { 1, 1, 1 } },
  solid     = { bg = REV.ICONS.bgSolid,     tint = { 0.06, 0.06, 0.08 } },
}
REV.THEME_ORDER = { "dark", "parchment", "solid" }
REV.THEME_ALPHAS = { 1, 0.85, 0.7 }

function UI.CurrentTheme()
  local c = (REV.db and REV.db.config) or {}
  return REV.THEMES[c.theme] or REV.THEMES.dark
end

function UI.ThemeAlpha()
  local c = (REV.db and REV.db.config) or {}
  local a = tonumber(c.themeAlpha)
  if not a or a < 0 or a > 1 then a = 0.85 end
  return a
end

-- Crea una textura cuadrada del tamaño indicado (para iconos chicos).
function UI.MakeIcon(parent, size, texture)
  local t = parent:CreateTexture(nil, "ARTWORK")
  t:SetWidth(size); t:SetHeight(size)
  if texture then t:SetTexture(texture) end
  return t
end

-- Aplica tema y opacidad al fondo de una ventana (el borde no cambia).
function UI.ApplyWindowTheme(f)
  if not f then return end
  local th = UI.CurrentTheme()
  f:SetBackdrop({
    bgFile = th.bg,
    edgeFile = "Interface\\DialogFrame\\UI-DialogBox-Border",
    tile = true, tileSize = 32, edgeSize = 32,
    insets = { left = 11, right = 12, top = 12, bottom = 11 },
  })
  f:SetBackdropColor(th.tint[1], th.tint[2], th.tint[3], UI.ThemeAlpha())
end

-- "Texto grande": sube 1 punto sobre el tamaño original de cada FontString.
local function scaleFontString(obj)
  if not obj or not (obj.GetObjectType and obj.GetFont and obj.SetFont) then return end
  if obj:GetObjectType() ~= "FontString" then return end
  local path, size, flags = obj:GetFont()
  if not path or not size then return end
  if not obj.revBaseFont then obj.revBaseFont = size end
  local big = REV.db and REV.db.config.bigText
  local want = obj.revBaseFont + (big and 1 or 0)
  if size ~= want then obj:SetFont(path, want, flags) end
end

local function scaleFonts(frame, depth)
  if not frame or depth > 8 then return end
  if frame.GetRegions then
    local regions = { frame:GetRegions() }
    for i = 1, #regions do scaleFontString(regions[i]) end
  end
  if frame.GetChildren then
    local children = { frame:GetChildren() }
    for i = 1, #children do scaleFonts(children[i], depth + 1) end
  end
end

-- Recorre las tres ventanas: cambio de tema/opacidad/texto en vivo, sin /reload.
function UI.ApplyTheme()
  local f = REV.mainFrame
  if f then UI.ApplyWindowTheme(f); scaleFonts(f, 0) end
  f = REV.optionsFrame
  if f then UI.ApplyWindowTheme(f); scaleFonts(f, 0) end
  f = REV.detailFrame
  if f then UI.ApplyWindowTheme(f); scaleFonts(f, 0) end
end

-- Las ventanas se construyen por demanda (el detalle, al primer click): al terminar
-- se aplica el escalado para que "texto grande" valga también en la primera apertura.
function UI.ApplyFontScale(f)
  if not f then return end
  scaleFonts(f, 0)
end

function REV:ResetAppearance()
  local c = self.db and self.db.config
  if not c then return end
  for k, v in pairs(REV.appearanceDefaults) do c[k] = v end
  UI.ApplyTheme()
  self:RefreshAll()
  self:Log("INFO", "Apariencia restablecida")
  self:Print(REV.T("app_reset"))
end
