-- Core.lua — namespace, base de datos, logs, utilidades, comandos y eventos
REV = REV or {}
local REV = REV
local T = REV.T

REV.name = "RaidEventsViewer"
REV.version = "0.1.0"
REV.SUPPORTED_SCHEMA = 1
REV.STALE_SECONDS = 30 * 60      -- a partir de aqui el HUD avisa "datos antiguos"
REV.GRACE_SECONDS = 30 * 60      -- una raid que empezo hace menos de esto aun cuenta como "ahora"
REV.CHANGE_KEEP = 7 * 86400      -- cuanto se conserva el historial de cambios
REV.CHANGE_BADGE = 3 * 86400     -- cuanto tiempo una raid nueva/movida lleva etiqueta
REV.MAX_ROSTER = 60              -- tope defensivo de entradas de roster por evento
REV.demoMode = false

-- Apariencia: valores de fábrica, compartidos por los DEFAULTS y "Restablecer apariencia".
REV.appearanceDefaults = { theme = "dark", themeAlpha = 0.85, showIcons = true, bigText = false }

local LOG_MAX = 300
local TICK_SECONDS = 20

local DEFAULTS = {
  config = {
    lang = "auto", alarmMin = 30, alarmScope = "mine", alarmSound = true,
    hudShow = true, hudRows = 3, hudLocked = false, hudOnlyMine = false,
    minimapShow = true, minimapAngle = 200, addonPath = "",
    filterDays = 14, filterServer = "", filterMine = false,
    theme = REV.appearanceDefaults.theme, themeAlpha = REV.appearanceDefaults.themeAlpha,
    showIcons = REV.appearanceDefaults.showIcons, bigText = REV.appearanceDefaults.bigText,
  },
  cache = {},      -- [id] = { t, title, server, leader }  (ultima lista conocida)
  changes = {},    -- { kind = "new"|"cancel"|"moved", id, title, server, t, oldT, ts, seen }
  alarmed = {},    -- [id] = t  (alarmas ya disparadas)
  log = {},        -- { ts, lvl, msg }
  lastGen = 0,     -- generatedAt del ultimo Data.lua procesado
}

local function copyDefaults(src, dst)
  for k, v in pairs(src) do
    if type(v) == "table" then
      if type(dst[k]) ~= "table" then dst[k] = {} end
      copyDefaults(v, dst[k])
    elseif dst[k] == nil then
      dst[k] = v
    end
  end
end

-------------------------------------------------------------------------------
-- Utilidades puras
-------------------------------------------------------------------------------
function REV.Esc(s) return (tostring(s or ""):gsub("|", "||")) end

-- Recorta a n bytes sin partir un caracter UTF-8
function REV.Truncate(s, n)
  s = tostring(s or "")
  if #s <= n then return s end
  local cut = n
  while cut > 0 do
    local b = s:byte(cut + 1)
    if b and b >= 128 and b < 192 then cut = cut - 1 else break end
  end
  return s:sub(1, cut) .. "..."
end

function REV.Ago(seconds)
  if seconds < 90 then return REV.T("ago_now") end
  local m = math.floor(seconds / 60 + 0.5)
  if m < 60 then return REV.T("ago_min", m) end
  local h = math.floor(m / 60)
  if h < 48 then return REV.T("ago_hour", h) end
  return REV.T("ago_day", math.floor(h / 24))
end

local function noon(t)
  local d = date("*t", t)
  return time({ year = d.year, month = d.month, day = d.day, hour = 12 })
end

function REV.DayDiff(t, now)
  now = now or time()
  return math.floor((noon(t) - noon(now)) / 86400 + 0.5)
end

function REV.When(t, now)
  now = now or time()
  local diff = REV.DayDiff(t, now)
  local hm = date("%H:%M", t)
  if diff == 0 then return REV.T("today") .. " " .. hm end
  if diff == 1 then return REV.T("tomorrow") .. " " .. hm end
  local d = date("*t", t)
  return string.format("%s %02d/%02d %s", REV.T("wd" .. d.wday), d.day, d.month, hm)
end

function REV.Until(t, now)
  now = now or time()
  local d = t - now
  if d <= 0 then return REV.T("live") end
  if d < 3600 then return REV.T("until_min", math.ceil(d / 60)) end
  if d < 86400 then return REV.T("until_hm", math.floor(d / 3600), math.floor((d % 3600) / 60)) end
  return REV.T("until_d", math.floor(d / 86400))
end

function REV.Hex(t, now)
  now = now or time()
  if t < now - REV.GRACE_SECONDS then return "888888" end
  if t <= now + 3600 then return "ff4040" end
  local diff = REV.DayDiff(t, now)
  if diff <= 0 then return "ff9933" end
  if diff == 1 then return "ffd100" end
  if diff <= 7 then return "33ff99" end
  return "cccccc"
end

-------------------------------------------------------------------------------
-- Chat y logs
-------------------------------------------------------------------------------
function REV:Print(msg)
  if DEFAULT_CHAT_FRAME then DEFAULT_CHAT_FRAME:AddMessage("|cff33ccff[REV]|r " .. tostring(msg)) end
end

function REV:Log(level, fmt, ...)
  local msg = fmt
  if select("#", ...) > 0 then
    local ok, r = pcall(string.format, fmt, ...)
    msg = ok and r or fmt
  end
  local entry = { ts = time(), lvl = level, msg = msg }
  local db = self.db
  if db then
    local log = db.log
    log[#log + 1] = entry
    while #log > LOG_MAX do table.remove(log, 1) end
  end
  if self.debug then self:Print("|cff888888[" .. level .. "]|r " .. REV.Esc(msg)) end
  if self.OnLog then self.OnLog(entry) end
end

-------------------------------------------------------------------------------
-- Datos
-------------------------------------------------------------------------------
-- Normaliza el bloque `detail` de Data.lua (contrato: Docs/DATA_FORMAT.md).
-- Descarta entradas sin nombre, recorta el roster y devuelve nil si no queda nada útil.
function REV.SanitizeDetail(d)
  if type(d) ~= "table" then return nil end
  local out = { roster = {} }
  local at = tonumber(d.detailAt)
  if at and at > 0 then out.detailAt = at end
  if type(d.description) == "string" and d.description ~= "" then out.description = d.description end
  if type(d.roster) == "table" then
    for _, s in ipairs(d.roster) do
      if #out.roster >= REV.MAX_ROSTER then break end
      if type(s) == "table" and type(s.name) == "string" and s.name ~= "" then
        out.roster[#out.roster + 1] = {
          name = s.name,
          class = type(s["class"]) == "string" and s["class"] or "",
          spec = type(s.spec) == "string" and s.spec or "",
          role = type(s.role) == "string" and s.role or "",
          status = type(s.status) == "string" and s.status or "other",
          position = tonumber(s.position),
          note = type(s.note) == "string" and s.note or "",
        }
      end
    end
  end
  if not out.description and #out.roster == 0 then return nil end
  return out
end

function REV:LoadEvents()
  local data = self.data
  self.events, self.dataOk = {}, false
  if type(data) ~= "table" then
    self:Log("ERROR", "REV_DATA no existe (Data.lua ausente o con errores de sintaxis)")
    return
  end
  if type(data.schema) ~= "number" or data.schema > self.SUPPORTED_SCHEMA then
    self:Log("ERROR", "Esquema de datos no soportado: %s (soportado: %d). Actualiza el addon o la extensión.", tostring(data.schema), self.SUPPORTED_SCHEMA)
    return
  end
  local list, bad = {}, 0
  for _, e in ipairs(type(data.events) == "table" and data.events or {}) do
    if type(e) == "table" and e.id ~= nil and type(e.t) == "number" and type(e.title) == "string" then
      list[#list + 1] = {
        id = tostring(e.id), t = e.t, title = e.title,
        server = tostring(e.server or "?"),
        leader = e.leader ~= nil and tostring(e.leader) or nil,
        signups = tonumber(e.signups),
        me = e.me and true or false,
        url = type(e.url) == "string" and e.url or nil,
        detail = REV.SanitizeDetail(e.detail),
      }
    else
      bad = bad + 1
    end
  end
  table.sort(list, function(a, b)
    if a.t ~= b.t then return a.t < b.t end
    return a.id < b.id
  end)
  self.events, self.dataOk = list, true
  if bad > 0 then self:Log("WARN", "%d evento(s) inválidos descartados al leer Data.lua", bad) end
end

function REV:GetUpcoming(onlyMine, days, server, query)
  local now, out = time(), {}
  local q = (query and query ~= "") and query:lower() or nil
  for _, e in ipairs(self.events or {}) do
    if e.t >= now - self.GRACE_SECONDS then
      local ok = true
      if onlyMine and not e.me then ok = false end
      if ok and days and days > 0 and e.t > now + days * 86400 then ok = false end
      if ok and server and server ~= "" and e.server ~= server then ok = false end
      if ok and q then
        local hay = e.title:lower() .. "\n" .. e.server:lower() .. "\n" .. (e.leader and e.leader:lower() or "")
        if not hay:find(q, 1, true) then ok = false end
      end
      if ok then out[#out + 1] = e end
    end
  end
  return out
end

function REV:FindEvent(id)
  if id == nil then return nil end
  for _, e in ipairs(self.events or {}) do
    if e.id == id then return e end
  end
  return nil
end

function REV:ServerList()
  local seen, names = {}, {}
  for _, e in ipairs(self.events or {}) do
    if not seen[e.server] then seen[e.server] = true; names[#names + 1] = e.server end
  end
  table.sort(names)
  table.insert(names, 1, "")
  return names
end

function REV:GetStatus()
  local d = self.data
  local st = { hasData = false, age = 0, stale = false, failed = 0, demo = self.demoMode }
  if self.dataOk and type(d.generatedAt) == "number" and d.generatedAt > 0 then
    st.hasData = true
    st.age = math.max(0, time() - d.generatedAt)
    st.stale = st.age > self.STALE_SECONDS
    if type(d.servers) == "table" and type(d.servers.failed) == "table" then st.failed = #d.servers.failed end
  end
  return st
end

function REV:StatusText()
  local st = self:GetStatus()
  if st.demo then return REV.T("status_demo") end
  if not st.hasData then return "|cffff9933" .. REV.T("status_nodata") .. "|r" end
  local s = REV.T("status_line", REV.Ago(st.age), #self:GetUpcoming(false, 0, "", ""))
  if st.stale then s = s .. " · " .. REV.T("status_stale") end
  if st.failed > 0 then s = s .. " · " .. REV.T("status_failed", st.failed) end
  return s
end

-- Etiquetas "nueva"/"movida" por id y contadores de cambios sin ver
function REV:RebuildChangeIndex()
  local idx, now = {}, time()
  for _, ch in ipairs(self.db.changes) do
    if ch.kind ~= "cancel" and now - ch.ts < self.CHANGE_BADGE then idx[ch.id] = ch.kind end
  end
  self.changeById = idx
end

function REV:CountUnseen()
  local n, c, m = 0, 0, 0
  for _, ch in ipairs(self.db.changes) do
    if not ch.seen then
      if ch.kind == "new" then n = n + 1 elseif ch.kind == "cancel" then c = c + 1 else m = m + 1 end
    end
  end
  return n, c, m
end

function REV:MarkChangesSeen()
  for _, ch in ipairs(self.db.changes) do ch.seen = true end
  self:RefreshAll()
end

function REV:RefreshAll()
  if self.UpdateHUD then self:UpdateHUD() end
  if self.UpdateMinimap then self:UpdateMinimap() end
  if self.RefreshMain then self:RefreshMain() end
  if self.RefreshOptions then self:RefreshOptions() end
  if self.RefreshDetail then self:RefreshDetail() end
end

function REV:SetPath(p)
  p = tostring(p or "")
  p = string.gsub(p, "^%s+", "")
  p = string.gsub(p, "%s+$", "")
  p = string.gsub(p, '^"(.*)"$', "%1")
  p = string.gsub(p, "[\\/]+$", "")
  self.db.config.addonPath = p
  if p ~= "" then
    self:Log("INFO", "Ruta del addon guardada: %s", p)
    if not p:lower():find("raideventsviewer$") then self:Log("WARN", "La ruta no termina en RaidEventsViewer") end
  end
  self:RefreshAll()
end

function REV:ResetCache()
  local db = self.db
  db.cache, db.changes, db.alarmed, db.lastGen = {}, {}, {}, 0
  self:RebuildChangeIndex()
  self:Log("INFO", "Caché y cambios reiniciados")
  self:RefreshAll()
end

-------------------------------------------------------------------------------
-- Modo demo (solo en memoria, no toca la caché ni dispara alarmas)
-------------------------------------------------------------------------------
function REV:BuildDemoData()
  local now, H = time(), 3600
  local demoRoster = {
    { name = "Bulwark",  ["class"] = "Warrior", spec = "Protection", role = "Tanks",   status = "primary", position = 1 },
    { name = "Osito",    ["class"] = "Druid",   spec = "Feral",      role = "Tanks",   status = "primary", position = 2 },
    { name = "Ken",      ["class"] = "Priest",  spec = "Holy",       role = "Healers", status = "primary", position = 1 },
    { name = "Luz",      ["class"] = "Paladin", spec = "Holy",       role = "Healers", status = "primary", position = 2 },
    { name = "Filo",     ["class"] = "Rogue",   spec = "Combat",     role = "Melee",   status = "primary", position = 1 },
    { name = "Totem",    ["class"] = "Shaman",  spec = "Enhancement",role = "Melee",   status = "primary", position = 2 },
    { name = "Flecha",   ["class"] = "Hunter",  spec = "Marksman",   role = "Ranged",  status = "primary", position = 1 },
    { name = "Sombra",   ["class"] = "Warlock", spec = "Affliction", role = "Ranged",  status = "primary", position = 2 },
    { name = "Mago",     ["class"] = "Mage",    spec = "Arcane",     role = "Ranged",  status = "primary", position = 3 },
    { name = "Dudoso",   ["class"] = "",        spec = "",           role = "",        status = "tentative", position = 0 },
    { name = "Tarde",    ["class"] = "",        spec = "",           role = "",        status = "late",      position = 0 },
    { name = "Banco",    ["class"] = "",        spec = "",           role = "",        status = "bench",     position = 0, note = "suplente" },
    { name = "Ausente",  ["class"] = "",        spec = "",           role = "",        status = "absence",   position = 0 },
  }
  return {
    schema = 1, generatedAt = now, source = "demo", servers = { total = 3, failed = { "Hermandad Caída" } },
    events = {
      { id = "d1", t = now + 2 * H, title = "ICC 25 Heroico", server = "Hermandad Alfa", leader = "Arthas", signups = 13, me = true,
        detail = { detailAt = now - 600, description = "Raid de prueba del modo demo: descripción larga para ver el ajuste de texto, los acentos y los saltos de línea. Loot MS > OS, traer consumibles.", roster = demoRoster } },
      { id = "d2", t = now + 26 * H, title = "Ulduar 10", server = "Hermandad Beta", leader = "Thorim", signups = 8 },
      { id = "d3", t = now + 3 * 86400, title = "Naxxramas 25", server = "Hermandad Alfa", leader = "Kel", signups = 19, me = true },
      { id = "d4", t = now + 6 * 86400, title = "ToGC 10 HC", server = "Hermandad Gamma", leader = "Anub", signups = 10 },
      { id = "d5", t = now + 12 * 86400, title = "Onyxia (nostalgia)", server = "Hermandad Beta", leader = "Ony", signups = 31 },
    },
  }
end

function REV:SetDemo(on)
  self.demoMode = on and true or false
  self.data = on and self:BuildDemoData() or REV_DATA
  self:LoadEvents()
  self:Print(REV.T(on and "demo_on" or "demo_off"))
  self:RefreshAll()
end

-------------------------------------------------------------------------------
-- Inicio
-------------------------------------------------------------------------------
local function resolveLang(pref)
  if pref == "es" or pref == "en" then return pref end
  local loc = GetLocale and GetLocale() or "enUS"
  return (loc:sub(1, 2) == "es") and "es" or "en"
end

function REV:Init()
  RaidEventsViewerDB = RaidEventsViewerDB or {}
  copyDefaults(DEFAULTS, RaidEventsViewerDB)
  self.db = RaidEventsViewerDB
  self.lang = resolveLang(self.db.config.lang)
  self.data = REV_DATA
  self.changeById = {}
  self:Log("INFO", "Addon v%s iniciado (idioma %s)", self.version, self.lang)
  self:LoadEvents()
  self:ProcessData()
  self:RebuildChangeIndex()
end

function REV:OnTick()
  if not self.db then return end
  self:CheckAlarms()
  if self.UpdateHUD then self:UpdateHUD() end
  if self.mainFrame and self.mainFrame:IsShown() and self.RefreshMainStatus then self:RefreshMainStatus() end
end

function REV:SafeBuild(name, fn)
  local ok, err = pcall(fn, self)
  if not ok then self:Log("ERROR", "Fallo al construir %s: %s", name, tostring(err)) end
end

function REV:OnLogin()
  self:SafeBuild("ventana principal", self.BuildMain)
  self:SafeBuild("ventana de opciones", self.BuildOptions)
  self:SafeBuild("HUD", self.BuildHUD)
  self:SafeBuild("minimapa", self.BuildMinimap)

  local st = self:GetStatus()
  if st.hasData then
    self:Print(REV.T("chat_loaded", self.version, #self:GetUpcoming(false, 0, "", ""), REV.Ago(st.age)))
    if st.stale then self:Print("|cffff9933" .. REV.T("stale_warn") .. "|r") end
  else
    self:Print(REV.T("nodata_hint"))
  end
  local n, c, m = self:CountUnseen()
  if n + c + m > 0 then self:Print("|cffffd100" .. REV.T("chat_changes", n, c, m) .. "|r") end

  self:CheckAlarms()
  self:RefreshAll()

  local ticker, acc = CreateFrame("Frame"), 0
  ticker:SetScript("OnUpdate", function(_, elapsed)
    acc = acc + elapsed
    if acc >= TICK_SECONDS then acc = 0; REV:OnTick() end
  end)
end

local ef = CreateFrame("Frame")
ef:RegisterEvent("ADDON_LOADED")
ef:RegisterEvent("PLAYER_LOGIN")
ef:SetScript("OnEvent", function(_, event, arg1)
  if event == "ADDON_LOADED" and arg1 == REV.name then
    REV:Init()
  elseif event == "PLAYER_LOGIN" then
    if REV.db then REV:OnLogin() end
  end
end)

-------------------------------------------------------------------------------
-- Comandos
-------------------------------------------------------------------------------
SLASH_RAIDEVENTSVIEWER1 = "/rev"
SLASH_RAIDEVENTSVIEWER2 = "/raidevents"
SlashCmdList["RAIDEVENTSVIEWER"] = function(msg)
  if not REV.db then return end
  local cmd, rest = tostring(msg or ""):match("^%s*(%S*)%s*(.-)%s*$")
  cmd = (cmd or ""):lower()
  local c = REV.db.config
  if cmd == "" then
    REV:ToggleMain()
  elseif cmd == "hud" then
    c.hudShow = not c.hudShow; REV:RefreshAll()
  elseif cmd == "log" or cmd == "logs" then
    REV:ShowOptions("logs")
  elseif cmd == "config" or cmd == "cfg" then
    REV:ShowOptions("config")
  elseif cmd == "options" or cmd == "opciones" then
    REV:ShowOptions()
  elseif cmd == "reload" then
    ReloadUI()
  elseif cmd == "alarm" then
    local n = tonumber(rest)
    if n and n >= 0 and n <= 1440 then c.alarmMin = math.floor(n); REV:RefreshAll() else REV:Print("/rev alarm <0-1440>") end
  elseif cmd == "path" then
    REV:SetPath(rest); REV:Print(REV.T("path_set", c.addonPath))
  elseif cmd == "demo" then
    REV:SetDemo(rest:lower() ~= "off")
  elseif cmd == "test" then
    REV:TestAlarm()
  elseif cmd == "lang" then
    if rest == "es" or rest == "en" or rest == "auto" then c.lang = rest; REV:Print(REV.T("lang_set", rest)) end
  elseif cmd == "debug" then
    REV.debug = not REV.debug; REV:Print("debug = " .. tostring(REV.debug))
  else
    REV:Print(REV.T("help_title"))
    for i = 1, 10 do REV:Print("  " .. REV.T("help_" .. i)) end
  end
end
