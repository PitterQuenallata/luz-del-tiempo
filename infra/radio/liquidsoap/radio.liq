# Radio La Luz del Tiempo: AutoDJ con playlists + entrada en vivo por estación.
#
# UN PROCESO POR ESTACIÓN (como AzuraCast): supervisa.sh arranca este archivo con STATION_SLUG=<slug>.
# Este proceso solo crea SU estación: su Icecast (icecast_port), su puerto de locutores (harbor_port) y su control (control_port).
# Si cambia su propia entrada en stations.json, se cierra y supervisa.sh lo vuelve a levantar:
# las demás estaciones no se tocan.
#
# Orden de prioridad de cada estación (de mayor a menor):
#   1. Locutor en vivo (harbor). Si conecta, manda.
#   2. Listas programadas cuando su horario está activo (programas.txt).
#   3. Listas en la rotación, por turnos (cada una completa), en el orden de la emisora.
#   4. Silencio (si no hay nada que sonar).
#
# Solo lo de la emisora (mount, calidad, HLS, contraseña, puertos) sale de /config/stations.json y la reinicia.
# Las listas (cuáles, su orden, aleatorio, audios), horarios y opciones salen de listas.txt, programas.txt,
# estado.txt y cada /config/playlists/<estacion>/<id>.m3u, y se aplican en caliente SIN reiniciar (ver autodj).

settings.log.stdout := true
settings.log.file := false
settings.log.level := 3

# Cada emisora tiene su propio Icecast en el mismo contenedor (como AzuraCast): el puerto es el de la estación.
icecast_host = "127.0.0.1"
icecast_password = environment.get("ICECAST_SOURCE_PASSWORD")
config_path = environment.get(default="/config/stations.json", "STATIONS_CONFIG")
config_dir = environment.get(default="/config", "CONFIG_DIR")

# Lectura segura de un archivo. La radio-api reemplaza los archivos con un renombrado: si se leen justo en
# ese instante, el error NO puede tumbar el hilo que los vigila (antes dejaba de actualizarse la rotación).
def leer_archivo(ruta, por_defecto) =
  try
    file.contents(ruta)
  catch err do
    por_defecto
  end
end

# Qué estación es este proceso (la pone supervisa.sh). Sin ella no hay nada que crear.
station_slug = environment.get(default="", "STATION_SLUG")

# Sin tipos explícitos: json.parse toma la forma del valor por defecto.
config_vacia = {stations = [{
    slug = "",
    name = "",
    mount = "",
    bitrate = 128,
    calidad_baja = 48,
    hls = false,
    live_password = "",
    harbor_port = 8005,
    icecast_port = 8000,
    control_port = 8004,
    autodj = false,
    enabled = false
  }]}
# Las listas (stations.json → playlists) ya no se leen de aquí: van en listas.txt y se aplican en caliente.
# Así, cambiar una lista no cuenta como cambio de la emisora y no la reinicia.
def leer_configuracion() =
  json.parse(default = config_vacia, leer_archivo(config_path, '{"stations": []}'))
end
config = leer_configuracion()

# Solo la estación de este proceso.
mi_estacion = list.filter(fun (s) -> s.slug == station_slug, config.stations)

# Clave de los comandos de control (la misma que usa la radio-api). Sin la clave, /telnet responde 401.
# Solo se revisa la ruta /telnet: las conexiones de los locutores (harbor) no pasan por aquí.
clave_control = environment.get(default="", "CONTROL_KEY")
def control_clave(req, res, next) =
  if req.path == "/telnet" and req.headers["x-liquidsoap-api-key"] != clave_control then
    res.status_code(401)
  else
    next(req, res)
  end
end
harbor.http.middleware.register(control_clave)

# Encendida o apagada cada emisora: lo escribe la radio-api en estado.txt.
# Se lee cada 2 s y NO reinicia Liquidsoap: solo abre o cierra el mount de esa emisora,
# así que encender o apagar una no corta a las demás.
estado_path = "#{config_dir}/estado.txt"
# Una línea por emisora: "slug 1" (encendida) o "slug 0" (apagada). Texto, no JSON, para no mezclar tipos con la configuración.
def leer_estado_lista() =
  texto = leer_archivo(estado_path, "")
  lineas = list.filter(fun (l) -> l != "", string.split(separator="\n", texto))
  list.map(fun (l) -> (list.nth(string.split(separator=" ", l), 0), list.nth(string.split(separator=" ", l), 1) == "1"), lineas)
end
estado_actual = ref(leer_estado_lista())
thread.run.recurrent(delay=2., fun () -> begin
  estado_actual := leer_estado_lista()
  2.
end)

# Claves de estado.txt: "slug" (emisora encendida), "slug.autodj" (AutoDJ activo), "slug/lista" (lista activa)
def estado_on(clave) =
  list.exists(fun (e) -> fst(e) == clave and snd(e), estado_actual())
end

def emisora_encendida(slug) = estado_on(slug) end

# Programas (horarios y opciones de cada lista), leídos cada 2 s.
# Línea: "slug/id;modo;interrumpe;una_sola;dia-inicio-fin,dia-inicio-fin" (o "-" sin horarios).
# modo: "programada" (solo suena en sus horarios) o "rotacion" (suena en la mezcla).
programas_path = "#{config_dir}/programas.txt"
def leer_horarios(texto) =
  partes = list.filter(fun (x) -> x != "" and x != "-", string.split(separator=",", texto))
  list.map(fun (x) -> begin
    v = string.split(separator="-", x)
    {day = int_of_string(list.nth(v, 0)), inicio = int_of_string(list.nth(v, 1)), fin = int_of_string(list.nth(v, 2))}
  end, partes)
end
def leer_programas() =
  texto = leer_archivo(programas_path, "")
  lineas = list.filter(fun (l) -> l != "", string.split(separator="\n", texto))
  list.map(fun (l) -> begin
    c = string.split(separator=";", l)
    (list.nth(c, 0), {modo = list.nth(c, 1), inter = list.nth(c, 2) == "1", una = list.nth(c, 3) == "1", hs = leer_horarios(list.nth(c, 4))})
  end, lineas)
end
programa_vacio = {modo = "rotacion", inter = true, una = false, hs = []}
programas_actuales = ref(leer_programas())
thread.run.recurrent(delay=2., fun () -> begin
  programas_actuales := leer_programas()
  2.
end)
def info_de(clave) = list.assoc(default=programa_vacio, clave, programas_actuales())
end

# Listas de cada emisora, leídas cada 2 s. Van FUERA de stations.json: crear, ordenar o editar listas,
# cambiar su modo aleatorio o subir audios NO reinicia la emisora (como el AutoDJ de AzuraCast).
# Línea: "slug/id;nombre;pistas;aleatorio". El orden de las líneas de una emisora es el orden de su rotación.
listas_path = "#{config_dir}/listas.txt"
def leer_listas() =
  texto = leer_archivo(listas_path, "")
  lineas = list.filter(fun (l) -> l != "", string.split(separator="\n", texto))
  list.map(fun (l) -> begin
    c = string.split(separator=";", l)
    n = list.length(c)
    (list.nth(c, 0), {
      nombre = n > 1 ? list.nth(c, 1) : "",
      pistas = n > 2 ? int_of_string(list.nth(c, 2)) : 0,
      aleatorio = n > 3 and list.nth(c, 3) == "1"
    })
  end, lineas)
end
listas_actuales = ref(leer_listas())
thread.run.recurrent(delay=2., fun () -> begin
  listas_actuales := leer_listas()
  2.
end)
def info_lista(clave) = list.assoc(default={nombre = "", pistas = 0, aleatorio = false}, clave, listas_actuales()) end
# Claves "slug/id" de las listas de ESTA emisora, en el orden de su rotación
def claves_estacion() =
  list.filter(fun (k) -> string.contains(prefix="#{station_slug}/", k), list.map(fst, listas_actuales()))
end

# Volumen parejo entre audios (como la normalización de AzuraCast). La radio-api mide cada audio una vez
# (LUFS integrado, EBU R128) y lo anota en volumen.txt; aquí se lee cada 30 s y, al pedir un audio, se le
# aplica la ganancia que lo lleva al objetivo. Un audio sin medir todavía suena como está.
# Formato: "#objetivo<TAB>-16" y luego "ruta<TAB>lufs<TAB>tamaño<TAB>fecha".
volumen_path = "#{config_dir}/volumen.txt"
volumen_texto = ref("")
volumen_objetivo = ref(-16.)
volumen_pistas = ref([])
def cargar_volumen() =
  t = leer_archivo(volumen_path, "")
  if t != "" and t != volumen_texto() then
    volumen_texto := t
    lineas = list.map(fun (l) -> string.split(separator="\t", l), list.filter(fun (l) -> l != "", string.split(separator="\n", t)))
    list.iter(fun (c) -> if list.length(c) >= 2 and list.nth(c, 0) == "#objetivo" then
      volumen_objetivo := float_of_string(default=-16., list.nth(c, 1)) end, lineas)
    volumen_pistas := list.filter_map(fun (c) -> if list.length(c) >= 2 and list.nth(c, 0) != "#objetivo" then
      (list.nth(c, 0), float_of_string(default=-70., list.nth(c, 1))) else null end, lineas)
  end
end
cargar_volumen()
thread.run.recurrent(delay=30., fun () -> begin cargar_volumen() 30. end)
# Ganancia (dB) para un audio: la diferencia con el objetivo, entre -15 y +15 dB. null si no está medido.
def ganancia_de(a) =
  medido = list.assoc(default=-70., a, volumen_pistas())
  if medido <= -70. then null else begin
    g = volumen_objetivo() - medido
    g > 15. ? 15. : (g < -15. ? -15. : g)
  end end
end

# Emisión a Icecast con el bitrate elegido (Liquidsoap exige una constante).
# fallible: si la fuente no tiene audio (emisora apagada), el mount se cierra en vez de transmitir silencio.
def emitir(st, src) =
  def salida(enc) =
    output.icecast(
      enc,
      fallible=true,
      id="#{st.slug}_icecast",
      host=icecast_host,
      port=st.icecast_port,
      password=icecast_password,
      mount=st.mount,
      name="#{st.name}",
      description="#{st.name}",
      genre="Cristiana",
      url="https://laluzdeltiempo.org",
      src
    )
  end
  if st.bitrate <= 64 then salida(%mp3(bitrate=64))
  elsif st.bitrate <= 96 then salida(%mp3(bitrate=96))
  elsif st.bitrate <= 128 then salida(%mp3(bitrate=128))
  elsif st.bitrate <= 192 then salida(%mp3(bitrate=192))
  elsif st.bitrate <= 256 then salida(%mp3(bitrate=256))
  else salida(%mp3(bitrate=320))
  end
end

# Codificador AAC de una calidad (kbps). Liquidsoap exige constantes, por eso una rama por calidad.
def aac_de(kbps) =
  if kbps <= 24 then %ffmpeg(format="mpegts", %audio(codec="aac", channels=2, samplerate=44100, b="24k", profile="aac_low"))
  elsif kbps <= 32 then %ffmpeg(format="mpegts", %audio(codec="aac", channels=2, samplerate=44100, b="32k", profile="aac_low"))
  elsif kbps <= 48 then %ffmpeg(format="mpegts", %audio(codec="aac", channels=2, samplerate=44100, b="48k", profile="aac_low"))
  elsif kbps <= 64 then %ffmpeg(format="mpegts", %audio(codec="aac", channels=2, samplerate=44100, b="64k", profile="aac_low"))
  elsif kbps <= 96 then %ffmpeg(format="mpegts", %audio(codec="aac", channels=2, samplerate=44100, b="96k", profile="aac_low"))
  elsif kbps <= 128 then %ffmpeg(format="mpegts", %audio(codec="aac", channels=2, samplerate=44100, b="128k", profile="aac_low"))
  elsif kbps <= 192 then %ffmpeg(format="mpegts", %audio(codec="aac", channels=2, samplerate=44100, b="192k", profile="aac_low"))
  else %ffmpeg(format="mpegts", %audio(codec="aac", channels=2, samplerate=44100, b="256k", profile="aac_low"))
  end
end

# Codificador AAC para HLS en fMP4 (más liviano que MPEG-TS: ~23 % menos bytes por segmento medido).
def aac_mp4(kbps) =
  if kbps <= 24 then %ffmpeg(format="mp4", movflags="frag_keyframe+empty_moov+default_base_moof", %audio(codec="aac", channels=2, samplerate=44100, b="24k", profile="aac_low"))
  elsif kbps <= 32 then %ffmpeg(format="mp4", movflags="frag_keyframe+empty_moov+default_base_moof", %audio(codec="aac", channels=2, samplerate=44100, b="32k", profile="aac_low"))
  elsif kbps <= 48 then %ffmpeg(format="mp4", movflags="frag_keyframe+empty_moov+default_base_moof", %audio(codec="aac", channels=2, samplerate=44100, b="48k", profile="aac_low"))
  elsif kbps <= 64 then %ffmpeg(format="mp4", movflags="frag_keyframe+empty_moov+default_base_moof", %audio(codec="aac", channels=2, samplerate=44100, b="64k", profile="aac_low"))
  elsif kbps <= 96 then %ffmpeg(format="mp4", movflags="frag_keyframe+empty_moov+default_base_moof", %audio(codec="aac", channels=2, samplerate=44100, b="96k", profile="aac_low"))
  elsif kbps <= 128 then %ffmpeg(format="mp4", movflags="frag_keyframe+empty_moov+default_base_moof", %audio(codec="aac", channels=2, samplerate=44100, b="128k", profile="aac_low"))
  elsif kbps <= 192 then %ffmpeg(format="mp4", movflags="frag_keyframe+empty_moov+default_base_moof", %audio(codec="aac", channels=2, samplerate=44100, b="192k", profile="aac_low"))
  else %ffmpeg(format="mp4", movflags="frag_keyframe+empty_moov+default_base_moof", %audio(codec="aac", channels=2, samplerate=44100, b="256k", profile="aac_low"))
  end
end

# Nombre de cada segmento HLS: sirve para que el reproductor pida el siguiente sin caché.
def hls_nombre_segmento(seg) =
  "#{seg.stream_name}_#{int_of_float(time())}_#{seg.position}.#{seg.extname}"
end

hls_dir = environment.get(default="/hls", "HLS_DIR")
# Emisoras que usan HLS en fMP4: una por línea en config/hls_fmp4.txt (si no existe, ninguna).
hls_fmp4_slugs = list.filter(fun (x) -> x != "", list.map(fun (x) -> string.trim(x), string.split(separator="\n", leer_archivo("#{config_dir}/hls_fmp4.txt", ""))))

# ¿Estamos dentro de la franja (día, inicio, fin) en hora local?
# week_day: 0 = domingo … 6 = sábado (igual que en la API). inicio/fin en minutos.
def dentro_de(h) =
  t = time.local()
  ahora = t.hour * 60 + t.min
  h.day == t.week_day and ahora >= h.inicio and ahora < h.fin
end

# Clave de la franja en la que estamos (vacía si no estamos en ninguna).
def franja_actual(hs) =
  activas = list.filter(dentro_de, hs)
  if list.length(activas) == 0 then "" else
    h = list.nth(activas, 0)
    "#{h.day}-#{h.inicio}-#{h.fin}"
  end
end

# Ayudas de listas de texto
def contiene(x, l) = list.exists(fun (y) -> y == x, l) end
# Posición de x en l (0 = primera), o -1 si no está
def posicion(x, l) =
  r = ref(-1)
  list.iter(fun (p) -> if r() < 0 and snd(p) == x then r := fst(p) end, list.indexed(l))
  r()
end
# Elementos de l desde la posición i (incluida)
def desde(i, l) = list.map(snd, list.filter(fun (p) -> fst(p) >= i, list.indexed(l))) end
# Primeros n elementos
def primeros(n, l) = list.map(snd, list.filter(fun (p) -> fst(p) < n, list.indexed(l))) end
def ruta_m3u(clave) = "#{config_dir}/playlists/#{clave}.m3u" end
def audios_de_texto(t) = list.filter(fun (l) -> string.match(pattern="^/", l), string.split(separator="\n", t)) end
# Fecha local (para que una franja de los miércoles sea otra cada semana)
def fecha_hoy() =
  t = time.local()
  "#{t.year}-#{t.year_day}"
end

# AUTODJ DE UNA EMISORA (como AzuraCast): UNA sola cola que decide audio por audio qué suena.
# - Si hay una lista programada en su horario, suena esa (en su orden o barajada, y vuelve a empezar si
#   el horario dura más que la lista). «Solo una pista» = un audio por horario.
# - Si no, la rotación: cada lista suena COMPLETA en su turno y después pasa la siguiente, en el orden de la emisora.
#   Las listas en orden suenan exactamente en su orden; las aleatorias se barajan en cada pasada, sin repetir
#   lo que sonó hace poco.
# - Todo se lee en vivo (listas.txt, programas.txt, estado.txt y cada .m3u): editar, ordenar, pausar o crear
#   listas NO reinicia la emisora. Si se edita la lista que suena, la cola se actualiza y sigue desde el audio actual.
# Devuelve la fuente y registra los comandos «saltar» y «siguiente_lista».
def autodj(st, vivo) =
  slug = st.slug
  historial = ref([])       # últimos audios de la emisora (para no repetir al barajar)
  HISTORIAL_MAX = 10
  # Barajar sin repetir: lo que sonó hace poco va al final de la pasada
  def barajar(audios) =
    h = historial()
    list.append(list.shuffle(list.filter(fun (a) -> not contiene(a, h), audios)), list.shuffle(list.filter(fun (a) -> contiene(a, h), audios)))
  end

  # Una cola por origen (rotación y programa). faltan: lo que queda de la pasada; sonaron: lo que ya sonó
  # en esta pasada (el más reciente primero); texto: el .m3u tal como se cargó (para notar ediciones).
  def nueva_cola() =
    clave = ref("")
    faltan = ref([])
    sonaron = ref([])
    total = ref(0)
    texto = ref("")
    aleatorio = ref(false)   # modo con el que se armó la pasada (si cambia en el panel, se rehace en caliente)
    def cargar(c) =
      t = leer_archivo(ruta_m3u(c), "")
      audios = audios_de_texto(t)
      clave := c
      texto := t
      total := list.length(audios)
      sonaron := []
      aleatorio := info_lista(c).aleatorio
      faltan := (aleatorio() ? barajar(audios) : audios)
    end
    # La lista se editó (audios agregados, quitados o reordenados): se rehace lo que falta sin volver a empezar.
    # En orden: sigue después del último audio que sonó. Aleatoria: lo que no sonó, barajado.
    def rehacer(t) =
      audios = audios_de_texto(t)
      texto := t
      total := list.length(audios)
      pendientes = list.filter(fun (a) -> not contiene(a, sonaron()), audios)
      aleatorio := info_lista(clave()).aleatorio
      if aleatorio() then
        faltan := barajar(pendientes)
      else
        i = posicion(list.hd(default="", sonaron()), audios)
        faltan := (i >= 0 ? list.filter(fun (a) -> not contiene(a, sonaron()), desde(i + 1, audios)) : pendientes)
      end
    end
    def tomar() =
      a = list.hd(default="", faltan())
      if a != "" then
        faltan := list.tl(faltan())
        sonaron := list.cons(a, sonaron())
        historial := primeros(HISTORIAL_MAX, list.cons(a, historial()))
      end
      a
    end
    # Un audio que se preparó pero no sonó vuelve al principio de lo que falta
    def devolver(a) =
      faltan := list.cons(a, faltan())
      sonaron := list.filter(fun (x) -> x != a, sonaron())
    end
    def vaciar() = faltan := [] end
    # Retomar después de un reinicio: carga la lista y sigue después del audio a
    def retomar(c, a) =
      cargar(c)
      sonaron := [a]
      rehacer(texto())
    end
    {clave = clave, faltan = faltan, total = total, texto = texto, aleatorio = aleatorio, cargar = cargar, rehacer = rehacer, tomar = tomar, devolver = devolver, vaciar = vaciar, retomar = retomar}
  end
  rot = nueva_cola()
  prog = nueva_cola()
  prog_franja = ref("")     # "clave|fecha|franja" del programa cargado en la cola prog
  hechos = ref([])          # franjas terminadas: «solo una pista» ya sonó, o se pasó a la siguiente lista
  # El audio que Liquidsoap ya tiene preparado (se pide uno por adelantado para que no haya silencio)
  precargado = ref({archivo = "", origen = "", clave = ""})
  def nada() = {archivo = "", origen = "", clave = ""} end

  def puede_rotar(c) = info_lista(c).pistas > 0 and estado_on(c) and info_de(c).modo != "programada" end

  # Lo que ve el oyente (metadatos/<slug>.txt, lo escribe la radio-api): título y artista de la BASE (lo que se
  # corrige en Medios), no las etiquetas del archivo, y qué mostrar si falta el título (radio, lista o archivo).
  # Se lee cada 2 s: corregir un título no reinicia nada. Sin archivo todavía, se usan las etiquetas del audio.
  meta_path = "#{config_dir}/metadatos/#{slug}.txt"
  meta_texto = ref("")
  meta_pistas = ref([])
  meta_faltante = ref("radio")
  meta_radio = ref(st.name)
  def cargar_metadatos() =
    t = leer_archivo(meta_path, "")
    if t != "" and t != meta_texto() then
      meta_texto := t
      lineas = list.map(fun (l) -> string.split(separator="\t", l), list.filter(fun (l) -> l != "", string.split(separator="\n", t)))
      list.iter(fun (c) -> if list.length(c) >= 2 and list.nth(c, 0) == "#faltante" then begin
        meta_faltante := list.nth(c, 1)
        if list.length(c) >= 3 and list.nth(c, 2) != "" then meta_radio := list.nth(c, 2) end
      end end, lineas)
      meta_pistas := list.filter_map(fun (c) -> if list.length(c) >= 2 and list.nth(c, 0) != "#faltante" then
        (list.nth(c, 0), (list.nth(c, 1), list.length(c) >= 3 ? list.nth(c, 2) : "")) else null end, lineas)
      log.important("AutoDJ: metadatos cargados (#{list.length(meta_pistas())} audios; sin título → #{meta_faltante()})")
    end
  end
  cargar_metadatos()
  thread.run.recurrent(delay=2., fun () -> begin cargar_metadatos() 2. end)
  def sin_comillas(x) = string.replace(pattern="\"", fun (_) -> "'", x) end
  # (título, artista) que se anuncia para un audio de la lista c
  def anuncio(a, c) =
    d = list.assoc(default=("", ""), a, meta_pistas())
    if fst(d) != "" then d
    elsif meta_faltante() == "lista" then (info_lista(c).nombre, "")
    elsif meta_faltante() == "archivo" then (path.remove_extension(path.basename(a)), "")
    else (meta_radio(), "")
    end
  end

  # Pedido con los datos para el panel: lista, posición en la pasada y total (los lee on_track)
  def pedido(q, a, origen) =
    c = q.clave()
    pos = q.total() - list.length(q.faltan())
    nombre = sin_comillas(info_lista(c).nombre)
    precargado := {archivo = a, origen = origen, clave = c}
    # Con metadatos de la base: título y artista anunciados (artista vacío = solo el título)
    extra = if meta_texto() == "" then "" else begin
      d = anuncio(a, c)
      ",title=\"#{sin_comillas(fst(d))}\",artist=\"#{sin_comillas(snd(d))}\""
    end end
    # Volumen parejo: la ganancia de este audio (la aplica normalize_track_gain en crear_estacion)
    g = ganancia_de(a)
    volumen = g == null ? "" : ",liq_normalize_track_gain=\"#{null.get(g)} dB\""
    request.create("annotate:luz_lista=\"#{nombre}\",luz_clave=\"#{c}\",luz_origen=\"#{origen}\",luz_pos=\"#{pos}\",luz_total=\"#{q.total()}\"#{extra}#{volumen}:#{a}")
  end

  # Siguiente lista de la rotación después de c (dando la vuelta). "" si ninguna puede sonar; c si es la única.
  def siguiente_de(c) =
    claves = claves_estacion()
    n = list.length(claves)
    i = posicion(c, claves)
    orden = list.init(n, fun (k) -> begin
      j = i + 1 + k
      list.nth(claves, j >= n ? j - n : j)
    end)
    list.hd(default="", list.filter(puede_rotar, orden))
  end

  # Programa que debe sonar ahora: (clave, "clave|fecha|franja") o ("", "")
  def programa_ahora() =
    candidatos = list.filter_map(fun (c) -> begin
      i = info_de(c)
      if i.modo == "programada" and estado_on(c) and info_lista(c).pistas > 0 then
        f = franja_actual(i.hs)
        k = "#{c}|#{fecha_hoy()}|#{f}"
        if f != "" and not contiene(k, hechos()) then (c, k) else null end
      else
        null
      end
    end, claves_estacion())
    list.hd(default=("", ""), candidatos)
  end

  def terminar_franja(k) = hechos := primeros(50, list.cons(k, hechos())) end

  def siguiente_programa(p) =
    c = fst(p)
    k = snd(p)
    if prog_franja() != k then
      prog_franja := k
      prog.cargar(c)
    end
    if list.is_empty(prog.faltan()) then prog.cargar(c) end
    a = prog.tomar()
    if a != "" and info_de(c).una then terminar_franja(k) end
    a
  end

  def siguiente_rotacion() =
    c = rot.clave()
    # La lista en turno ya no puede sonar (pausada, programada, sin audios o borrada): pasa la siguiente
    if c != "" and not puede_rotar(c) then rot.vaciar() end
    if list.is_empty(rot.faltan()) then
      s = siguiente_de(c)
      if s != "" then rot.cargar(s) end
    end
    rot.tomar()
  end

  # Posición de la rotación guardada en disco al empezar cada audio: tras un reinicio sigue después del que
  # sonaba (no vuelve a la primera lista). La escribe on_track con lo que SUENA, no con lo preparado.
  pos_path = "#{config_dir}/ahora/#{slug}.pos"
  def guardar_posicion(c, a) =
    try
      file.write(append=false, data="#{c}\n#{a}\n", pos_path)
    catch _ do
      ()
    end
  end

  def siguiente_audio() =
    p = programa_ahora()
    a = fst(p) != "" ? siguiente_programa(p) : ""
    if a != "" then
      pedido(prog, a, snd(p))
    else
      b = siguiente_rotacion()
      if b == "" then
        precargado := nada()
        null
      else
        pedido(rot, b, "rot")
      end
    end
  end

  rd = request.dynamic(id="#{slug}_autodj", retry_delay=2., siguiente_audio)

  # Al arrancar: retomar la lista y el audio donde iba la rotación
  begin
    v = string.split(separator="\n", leer_archivo(pos_path, ""))
    if list.length(v) >= 2 and puede_rotar(list.nth(v, 0)) then
      rot.retomar(list.nth(v, 0), list.nth(v, 1))
      log.important("AutoDJ: se retoma la lista #{list.nth(v, 0)} (quedan #{list.length(rot.faltan())} de #{rot.total()})")
    end
  end

  # Descarta el audio preparado para que el siguiente se elija de nuevo. Con devolver=true vuelve a su cola
  # (no se pierde: sonará cuando le toque). La cola del motor solo tiene el preparado, nunca el que suena.
  # soltar: quita el preparado de la cola del motor (true si había uno). preparar: pide el siguiente ya.
  def soltar(devolver) =
    q = rd.queue()
    if list.is_empty(q) then false else begin
      p = precargado()
      if devolver and p.archivo != "" then
        cola = p.origen == "rot" ? rot : prog
        if cola.clave() == p.clave then cola.devolver(p.archivo) end
      end
      rd.set_queue([])
      list.iter(request.destroy, q)
      precargado := nada()
      true
    end end
  end
  def preparar() = ignore(rd.fetch()) end
  def repreparar(devolver) = if soltar(devolver) then preparar() end end

  # Qué suena: lo actualiza on_track (luz_origen = "rot" o la franja del programa; luz_clave = su lista)
  origen_sonando = ref("")
  clave_sonando = ref("")
  # Lista de la rotación que suena ahora (en su último audio, la cola ya puede tener cargada la siguiente)
  def lista_rotacion_sonando() = (origen_sonando() == "rot" and clave_sonando() != "") ? clave_sonando() : (rot.clave()) end

  # Cada segundo: entra o cambia un programa. El audio preparado era de la rotación: vuelve a su cola y el
  # programa entra en el siguiente corte («esperar a que termine») o de inmediato si «interrumpe».
  vigente = ref("")
  thread.run.recurrent(delay=1., fun () -> begin
    p = programa_ahora()
    k = snd(p)
    if k != vigente() then
      vigente := k
      if k != "" and precargado().origen != k then
        log.important("AutoDJ: entra el programa #{fst(p)}")
        repreparar(true)
        if info_de(fst(p)).inter and not vivo.is_ready() and origen_sonando() != k then rd.skip() end
      end
    end
    1.
  end)

  # Cada 2 s: listas editadas, pausadas o con otro modo se aplican a la cola sin cortar lo que suena.
  thread.run.recurrent(delay=2., fun () -> begin
    list.iter(fun (q) -> begin
      c = q.clave()
      if c != "" then
        texto = leer_archivo(ruta_m3u(c), "")
        # Vacío = lectura durante un reemplazo: no cuenta como edición
        # Editada (otros audios u orden) o con otro modo (Secuencial ↔ Aleatorio): se rehace lo que falta
        if texto != "" and (texto != q.texto() or info_lista(c).aleatorio != q.aleatorio()) then
          # El preparado (si es de esta lista) vuelve a la cola: la lista nueva sigue después del audio que SUENA
          solto = precargado().clave == c and soltar(true)
          q.rehacer(texto)
          log.important("AutoDJ: la lista #{c} cambió; quedan #{list.length(q.faltan())} de #{q.total()}")
          if solto then preparar() end
        end
      end
    end, [rot, prog])
    # La lista en turno se pausó o pasó a programada: el audio preparado ya no le toca
    p = precargado()
    if p.origen == "rot" and p.clave != "" and not puede_rotar(p.clave) then
      rot.vaciar()
      repreparar(false)
    end
    2.
  end)

  # Saltar: pasa al audio preparado (el siguiente de la cola). Con locutor en vivo no se toca nada.
  server.register(namespace=slug, usage="saltar", description="Saltar la pista que suena", "saltar", fun (_) -> begin
    if vivo.is_ready() then "en_vivo" else begin
      rd.skip()
      "ok"
    end end
  end)
  # Siguiente lista: termina la lista que suena y empieza la siguiente de la rotación desde su primer audio.
  # Si suena un programa en su horario, se da por terminado y vuelve la rotación.
  server.register(namespace=slug, usage="siguiente_lista", description="Pasar a la siguiente lista", "siguiente_lista", fun (_) -> begin
    o = origen_sonando()
    if vivo.is_ready() then "en_vivo"
    elsif o != "" and o != "rot" then begin
      terminar_franja(o)
      repreparar(false)
      rd.skip()
      "ok"
    end
    else begin
      c = lista_rotacion_sonando()
      s = siguiente_de(c)
      if s == "" or s == c then "una_sola" else begin
        rot.cargar(s)
        repreparar(false)
        rd.skip()
        "ok"
      end end
    end end
  end)

  # Lo que viene (para el panel): audio preparado, su lista y la lista que sigue en la rotación.
  # Se escribe solo si cambia. Líneas: archivo, lista del archivo, siguiente lista, programa en su horario.
  cola_path = "#{config_dir}/ahora/#{slug}.cola"
  ultima_cola = ref("")
  thread.run.recurrent(delay=2., fun () -> begin
    p = precargado()
    c = lista_rotacion_sonando()
    s = siguiente_de(c)
    siguiente_lista = (s != "" and s != c) ? info_lista(s).nombre : ""
    c_prog = fst(programa_ahora())
    nombre_prog = c_prog != "" ? info_lista(c_prog).nombre : ""
    lista_preparado = info_lista(p.clave).nombre
    datos = "#{p.archivo}\n#{lista_preparado}\n#{siguiente_lista}\n#{nombre_prog}\n"
    if datos != ultima_cola() then
      try
        file.write(append=false, data=datos, cola_path)
        ultima_cola := datos
      catch _ do
        ()
      end
    end
    2.
  end)

  rd.{origen_sonando = origen_sonando, clave_sonando = clave_sonando, guardar_posicion = guardar_posicion}
end

def crear_estacion(st) =
  log.important("Estación #{st.slug} -> #{st.mount} (#{st.bitrate} kbps)")

  # Locutor en vivo: BUTT/OBS se conecta a harbor con mount = slug y su contraseña.
  # Colchón corto (3 s, no los 12 s de fábrica) y 8 s sin datos = desconectado: cuando el locutor corta o se
  # cae la red, el AutoDJ entra enseguida en vez de seguir sonando el audio guardado. El emisor manda silencio
  # cuando la fuente no suena, así que una pausa no corta la conexión.
  vivo = input.harbor(
    id="#{st.slug}_vivo",
    buffer=3.,
    max=10.,
    timeout=8.,
    port=st.harbor_port,
    password=st.live_password,
    st.slug
  )

  # AutoDJ: se puede encender o apagar sin reiniciar (estado.txt, clave "slug.autodj").
  musica = autodj(st, vivo)
  # Cada audio del AutoDJ con su ganancia (volumen parejo entre canciones, prédicas y cuñas)
  musica_gated = switch(track_sensitive=false, [((fun () -> estado_on("#{st.slug}.autodj")), normalize_track_gain(musica))])
  # El locutor no es un archivo que se pueda medir antes: se nivela en el momento (control automático de
  # ganancia, suave: sube despacio y no infla el silencio entre frases)
  vivo_nivelado = normalize(target=-16., lufs=true, gain_min=-10., gain_max=10., threshold=-45., up=8., down=0.5, vivo)
  fuentes = [vivo_nivelado, musica_gated, blank()]

  radio = fallback(id="#{st.slug}", track_sensitive=false, fuentes)

  # Ahora suena: al cambiar de pista se escribe título, artista, lista y hora de inicio.
  # La radio-api lo lee para el panel (ahora/<slug>.txt).
  # Líneas: título, artista, lista, inicio (unix), archivo, posición en la lista, total de la lista.
  # El título de la base de datos se completa en la API cuando el archivo no trae etiquetas.
  ahora_path = "#{config_dir}/ahora/#{st.slug}.txt"
  historial_path = "#{config_dir}/historial/#{st.slug}.log"
  radio.on_track(synchronous=false, fun (m) -> begin
    titulo = list.assoc(default="", "title", m)
    artista = list.assoc(default="", "artist", m)
    lista = list.assoc(default="", "luz_lista", m)
    pos = list.assoc(default="", "luz_pos", m)
    total = list.assoc(default="", "luz_total", m)
    origen = list.assoc(default="", "luz_origen", m)
    musica.origen_sonando := origen
    musica.clave_sonando := list.assoc(default="", "luz_clave", m)
    archivo = list.assoc(default="", "filename", m)
    if origen == "rot" then musica.guardar_posicion(list.assoc(default="", "luz_clave", m), archivo) end
    inicio = int_of_float(time())
    try
      file.write(append=false, data="#{titulo}\n#{artista}\n#{lista}\n#{inicio}\n#{archivo}\n#{pos}\n#{total}\n", ahora_path)
    catch err do
      log.important("No se pudo escribir ahora/#{st.slug}.txt: #{err}")
    end
    # Historial de reproducción: una línea por pista que empieza (la radio-api la importa a la base).
    # Sin archivo (silencio al arrancar, cambio de fuente) no se anota: dejaba filas vacías en el panel.
    if archivo != "" then try
      file.write(append=true, data="#{inicio}\t#{titulo}\t#{artista}\t#{lista}\t#{archivo}\n", historial_path)
    catch err do
      log.important("No se pudo anotar el historial de #{st.slug}: #{err}")
    end end
  end)

  # Puerto de control de esta emisora: interno (no se publica). Liquidsoap atiende solo /telnet, con clave.
  server.harbor(port=st.control_port)
  # Compuerta: la emisora solo suena si está encendida (estado.txt). Apagada, no hay fuente y el mount se cierra.
  # Limitador final: ningún pico pasa de -1.5 dB (no satura al subir audios bajos) y medidor de lo que sale al aire.
  al_aire = lufs(window=3., limit(threshold=-1.5, radio))
  # Lo que sale al aire, cada segundo: LUFS corto (3 s), momentáneo (0,4 s), promedio de la pista, hora y si
  # hay un locutor conectado (1/0).
  # Lo lee la radio-api para el panel (Resumen de emisión y Dashboard).
  vol_path = "#{config_dir}/ahora/#{st.slug}.vol"
  thread.run.recurrent(delay=1., fun () -> begin
    locutor = vivo.is_ready() ? "1" : "0"
    try
      file.write(append=false, data="#{al_aire.lufs()}\t#{al_aire.lufs_momentary()}\t#{al_aire.lufs_integrated()}\t#{int_of_float(time())}\t#{locutor}\n", vol_path)
    catch _ do () end
    1.
  end)
  compuerta = switch(track_sensitive=false, [((fun () -> emisora_encendida(st.slug)), al_aire)])
  fmp4 = list.mem(st.slug, hls_fmp4_slugs)
  # HLS adaptable: dos calidades AAC (la de la estación y la baja para señal lenta).
  # El reproductor elige la que puede sostener; las listas maestras son live.m3u8 y las variantes alta.m3u8 y baja.m3u8.
  # Formato del HLS: fMP4 (.m4s) solo para las emisoras listadas en hls_fmp4.txt; el resto sigue en MPEG-TS.
  if st.hls and fmp4 then
    output.file.hls(fallible=true, playlist="live.m3u8", segment_duration=4., segments=5, segments_overhead=2,
      segment_name=hls_nombre_segmento, "#{hls_dir}/#{st.slug}",
      [("alta", aac_mp4(st.bitrate)), ("baja", aac_mp4(st.calidad_baja))], compuerta)
  elsif st.hls then
    output.file.hls(fallible=true, playlist="live.m3u8", segment_duration=4., segments=5, segments_overhead=2,
      segment_name=hls_nombre_segmento, "#{hls_dir}/#{st.slug}",
      [("alta", aac_de(st.bitrate)), ("baja", aac_de(st.calidad_baja))], compuerta)
  end
  emitir(st, compuerta)
end

if list.length(mi_estacion) == 0 then
  log.important("No hay estación «#{station_slug}» en stations.json: este proceso termina")
  shutdown()
else
  list.iter(fun (st) -> crear_estacion(st), mi_estacion)
end

# Mantiene vivo el proceso (la estación puede estar apagada: no hay fuente y el mount se cierra).
output.dummy(blank())

# Reinicio solo de ESTA estación: se compara su propia entrada de stations.json (no el archivo entero).
# Si cambia (calidad, mount, contraseña, playlists…), este proceso se cierra y supervisa.sh lo vuelve a
# levantar. Las demás estaciones siguen sonando sin cortes.
# Se revisa cada 2 s en vez de usar file.watch: la radio-api escribe el archivo con un renombrado.
# Una lectura vacía o fallida NO cuenta como cambio (podría ser un reemplazo en curso).
def entrada_de_esta_estacion() =
  texto = leer_archivo(config_path, "")
  if texto == "" then "" else
    json.stringify(list.filter(fun (s) -> s.slug == station_slug, json.parse(default=config_vacia, texto).stations))
  end
end
entrada_inicial = json.stringify(mi_estacion)
thread.run.recurrent(delay=2., fun () -> begin
  actual = entrada_de_esta_estacion()
  if actual != "" and actual != entrada_inicial then
    log.important("La configuración de «#{station_slug}» cambió: se reinicia solo esta estación")
    shutdown()
  end
  2.
end)
