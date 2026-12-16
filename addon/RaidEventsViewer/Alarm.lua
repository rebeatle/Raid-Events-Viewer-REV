-- Alarm.lua — aviso N minutos antes de cada raid (todo dentro del juego, sin depender de Chrome)
local REV = REV

function REV:FireAlarm(ev, mins)
  local msg = REV.T("alarm_msg", mins, REV.Esc(ev.title), REV.Esc(ev.server))
  self:Print("|cffffd100" .. msg .. "|r")
  if UIErrorsFrame then UIErrorsFrame:AddMessage(msg, 1, 0.82, 0, 1, 6) end
  if self.db.config.alarmSound then pcall(PlaySound, "RaidWarning") end
  self:Log("INFO", "ALARMA: %s", msg)
end

-- Se dispara una vez por raid y hora (si la raid se mueve, se vuelve a armar).
-- Si entras al juego cuando ya estás dentro de la ventana, avisa una sola vez.
function REV:CheckAlarms()
  if self.demoMode or not self.db then return end
  local c = self.db.config
  if not c.alarmMin or c.alarmMin <= 0 then return end
  local now = time()
  local window = c.alarmMin * 60
  for _, ev in ipairs(self.events or {}) do
    local delta = ev.t - now
    if delta > 0 and delta <= window and (c.alarmScope == "all" or ev.me) and self.db.alarmed[ev.id] ~= ev.t then
      self.db.alarmed[ev.id] = ev.t
      self:FireAlarm(ev, math.max(1, math.ceil(delta / 60)))
    end
  end
end

function REV:TestAlarm()
  self:FireAlarm({ title = "Raid de prueba", server = "Test" }, 30)
end
