-- Diff.lua — compara el Data.lua actual con la lista guardada y detecta raids nuevas, movidas y canceladas
local REV = REV

function REV:AddChange(kind, ev, oldT)
  table.insert(self.db.changes, {
    kind = kind, id = ev.id, title = ev.title, server = ev.server,
    t = ev.t, oldT = oldT, ts = time(), seen = false,
  })
end

-- Reglas clave:
--  * Primera carga (caché vacía y lastGen = 0): solo línea base, sin cambios.
--  * Una raid futura que desaparece se marca "cancelada" SOLO si su servidor no está en servers.failed
--    (si el servidor falló, no sabemos nada de él: se conserva en la caché).
--  * Si fallaron TODOS los servidores, no se compara nada.
--  * Una raid que ya había empezado cuando se generó el archivo nuevo solo "expira": la extensión
--    exporta únicamente eventos futuros respecto de generatedAt, así que su ausencia está explicada
--    por el filtro de tiempo y no prueba una cancelación (evita la CANCELADA falsa al hacer /reload
--    durante o después de una raid).
function REV:ProcessData()
  local db, data = self.db, self.data
  local now = time()
  if not self.dataOk then
    self:Log("WARN", "Sin datos válidos: no se comparan cambios")
    return
  end
  local gen = tonumber(data.generatedAt) or 0
  if gen <= 0 then
    self:Log("INFO", "Data.lua es el archivo inicial vacío (la extensión aún no ha exportado)")
    return
  end
  if gen == db.lastGen then
    self:Log("INFO", "Datos sin novedades desde la última carga (generados %s)", date("%d/%m %H:%M", gen))
    return
  end
  if gen < db.lastGen then
    self:Log("WARN", "Data.lua (%s) es más antiguo que el último procesado (%s): se ignora la comparación",
      date("%d/%m %H:%M", gen), date("%d/%m %H:%M", db.lastGen))
    return
  end

  local failed, nFailed, total = {}, 0, 0
  if type(data.servers) == "table" then
    total = tonumber(data.servers.total) or 0
    if type(data.servers.failed) == "table" then
      for _, name in ipairs(data.servers.failed) do
        failed[tostring(name)] = true
        nFailed = nFailed + 1
      end
    end
  end
  if total > 0 and nFailed >= total then
    self:Log("WARN", "Fallaron todos los servidores en la última exportación: se conserva la caché sin comparar")
    return
  end

  local baseline = (db.lastGen == 0) and (next(db.cache) == nil)
  local old, new = db.cache, {}
  local cutoff = now - self.GRACE_SECONDS
  local s = { new = 0, moved = 0, cancel = 0, expired = 0, kept = 0, baseline = baseline }

  for _, ev in ipairs(self.events) do
    if ev.t >= cutoff then
      local prev = old[ev.id]
      if not baseline then
        if not prev then
          self:AddChange("new", ev); s.new = s.new + 1
          self:Log("CHANGE", "NUEVA: %s (%s) %s", ev.title, ev.server, date("%d/%m %H:%M", ev.t))
        elseif prev.t ~= ev.t then
          self:AddChange("moved", ev, prev.t); s.moved = s.moved + 1
          self:Log("CHANGE", "MOVIDA: %s (%s) %s -> %s", ev.title, ev.server, date("%d/%m %H:%M", prev.t), date("%d/%m %H:%M", ev.t))
        end
      end
      new[ev.id] = { t = ev.t, title = ev.title, server = ev.server, leader = ev.leader }
    end
  end

  for id, prev in pairs(old) do
    if not new[id] then
      if prev.t < cutoff then
        s.expired = s.expired + 1
      elseif prev.t <= gen then
        -- Ya había empezado al generarse el archivo: la extensión no lo exporta, no es cancelación.
        s.expired = s.expired + 1
        self:Log("DEBUG", "EXPIRADA (empezó antes de generar el archivo): %s (%s) %s",
          prev.title, prev.server, date("%d/%m %H:%M", prev.t))
      elseif failed[prev.server] then
        new[id] = prev; s.kept = s.kept + 1
      else
        self:AddChange("cancel", { id = id, title = prev.title, server = prev.server, t = prev.t })
        s.cancel = s.cancel + 1
        self:Log("CHANGE", "CANCELADA: %s (%s) %s", prev.title, prev.server, date("%d/%m %H:%M", prev.t))
      end
    end
  end

  db.cache, db.lastGen = new, gen
  for id in pairs(db.alarmed) do
    if not new[id] then db.alarmed[id] = nil end
  end
  local keep = {}
  for _, ch in ipairs(db.changes) do
    if now - ch.ts <= self.CHANGE_KEEP then keep[#keep + 1] = ch end
  end
  while #keep > 150 do table.remove(keep, 1) end
  db.changes = keep

  self:Log("INFO", "Datos procesados (%s): +%d nuevas, %d movidas, -%d canceladas, %d expiradas, %d conservadas por servidor caído",
    baseline and "línea base" or "comparación", s.new, s.moved, s.cancel, s.expired, s.kept)
  self.lastSummary = s
  return s
end
