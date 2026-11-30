import { CalendarDays } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { useEmisorasPublicas, useSchedule, useStations } from "../api";
import type { Station } from "../api/types";
import { absoluta, Seo } from "../components/Seo";
import { Equalizer } from "../components/ui/Equalizer";
import { PlayPauseIcon } from "../components/ui/PlayPauseIcon";
import { Reveal, RowHeading } from "../components/ui/Reveal";
import { SmartImage } from "../components/ui/SmartImage";
import { LoadError, Sk, SkeletonRegion, SkText } from "../components/ui/Skeleton";
import { Tilt } from "../components/ui/Tilt";
import { splitSchedule } from "../lib/schedule";
import { type Calidad, usePlayer } from "../player/PlayerProvider";
import { stagger } from "../lib/motion";

/** Datos estructurados: cada emisora como RadioStation de schema.org. */
function jsonLd(stations: Station[]) {
  return {
    "@context": "https://schema.org",
    "@graph": stations.map((s) => ({
      "@type": "RadioStation",
      name: s.name,
      description: s.description,
      genre: s.genre,
      url: absoluta("/radio"),
      ...(s.imageUrl ? { image: absoluta(s.imageUrl) } : {}),
      openingHours: "Mo-Su 00:00-23:59",
      parentOrganization: { "@type": "Organization", name: "Ministerio Luz del Tiempo" },
      address: { "@type": "PostalAddress", addressCountry: "BO" },
    })),
  };
}

// Las mismas calidades y palabras que la app (apps/mobile, Reproductor)
const CALIDADES: { id: Calidad; texto: string }[] = [
  { id: "auto", texto: "Automática" },
  { id: "alta", texto: "Alta calidad" },
  { id: "baja", texto: "Red inestable" },
];

/**
 * /radio: la misma estructura que la app. Arriba el reproductor de la emisora elegida,
 * luego las emisoras (al elegir una, el reproductor cambia a ella) y la programación de hoy.
 */
export default function Radio() {
  const { data: stations = [], isPending, isError, refetch } = useStations();
  const { data: schedule = [] } = useSchedule();
  const player = usePlayer();
  const [elegida, setElegida] = useState<string | null>(null);

  const main = stations.find((s) => s.isMain) ?? stations[0];
  const emisora = stations.find((s) => s.slug === elegida) ?? main;

  const seo = (
    <Seo
      title="Radio en vivo 24/7 · La Luz del Tiempo"
      description="Escucha en vivo Radio La Luz del Tiempo y sus emisoras de música, prédicas y salud. Gratis, las 24 horas y sin anuncios, desde Bolivia."
      jsonLd={stations.length ? jsonLd(stations) : undefined}
    />
  );
  if (!emisora)
    return (
      <>
        {seo}
        {isError ? (
          <div className="contenedor py-10">
            <LoadError onRetry={() => void refetch()} message="No pudimos cargar la radio" />
          </div>
        ) : isPending ? (
          <RadioSkeleton />
        ) : null}
      </>
    );

  const sonando = player.status === "playing" || player.status === "loading" || player.status === "paused";
  const esta = player.station?.slug === emisora.slug;
  const enMarcha = esta && (player.status === "playing" || player.status === "loading");
  // Igual que la app: la programación de hoy es la de todas las emisoras
  const { current, all } = splitSchedule(schedule);
  const programa = current && !current.relleno ? current : null;
  const tieneHls = Boolean(emisora.hlsUrl);
  const pulsar = () => (esta && sonando ? player.toggle() : player.play(emisora));

  return (
    <>
      {seo}

      <section className="contenedor flex flex-col gap-8 py-10 pt-24 md:pt-28">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-oro-400">Radio en vivo</p>
          <h1 className="titulo mt-1 text-[clamp(32px,4vw,56px)] leading-tight">La Luz del Tiempo</h1>
        </div>

        {/* Reproductor: la emisora elegida */}
        <div className="relative isolate overflow-hidden rounded-2xl border border-white/10 p-6 md:p-8" style={{ background: "linear-gradient(90deg,#0f1c3a 0%,#17337a 50%,#0f1c3a 100%)" }}>
          {emisora.imageUrl && (
            <SmartImage src={emisora.imageUrl} alt="" sizes="100vw" className="absolute inset-0 -z-10 h-full w-full object-cover opacity-20" />
          )}
          <div className="flex flex-col gap-6">
            <span className="flex items-center gap-2">
              {programa ? (
                <span className="flex items-center gap-2 rounded-full border border-white/10 bg-noche-900/60 px-3 py-1 text-sm text-oro-200">
                  <span className="relative flex h-2 w-2" aria-hidden>
                    <span className="absolute inset-0 animate-ping rounded-full bg-oro-400/70" />
                    <span className="relative h-2 w-2 rounded-full bg-oro-400" />
                  </span>
                  En vivo
                </span>
              ) : (
                <span className="text-xs font-semibold uppercase tracking-wide text-niebla-300">{emisora.isMain ? "Señal principal" : emisora.genre}</span>
              )}
            </span>

            <div className="flex flex-col gap-2">
              <h2 className="titulo text-[clamp(28px,3.4vw,44px)] leading-tight">{emisora.name}</h2>
              <p className="text-lg font-semibold text-niebla-100">{programa?.programName ?? emisora.nowPlaying ?? emisora.description}</p>
              {programa?.host && <p className="text-sm text-niebla-300">{programa.host}</p>}
            </div>

            {tieneHls && (
              <div role="radiogroup" aria-label="Calidad" className="flex flex-wrap gap-2">
                {CALIDADES.map((c) => {
                  const elegida = player.calidad === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="radio"
                      aria-checked={elegida}
                      onClick={() => player.setCalidad(c.id)}
                      className={`cursor-pointer rounded-full border px-3 py-1 text-xs transition-colors ${elegida ? "border-white bg-white/15 font-semibold text-white" : "border-white/30 text-white/80 hover:border-white/60"}`}
                    >
                      {c.texto}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={pulsar}
                disabled={!emisora.streamUrl && !emisora.hlsUrl}
                aria-pressed={enMarcha}
                aria-label={enMarcha ? `Parar ${emisora.name}` : `Escuchar en vivo ${emisora.name}`}
                className="flex h-12 items-center gap-3 rounded-xl bg-oro-500 px-6 py-3 text-base font-semibold text-noche-900 transition-colors hover:bg-oro-400 disabled:cursor-not-allowed disabled:bg-noche-700 disabled:text-niebla-100"
              >
                <PlayPauseIcon playing={enMarcha} size={20} />
                {!emisora.streamUrl && !emisora.hlsUrl ? "Transmisión por confirmar" : enMarcha ? "Parar" : "Escuchar en vivo"}
              </button>
              {enMarcha && <Equalizer active color="#e2a927" bars={6} className="h-7" />}
            </div>
            {player.status === "error" && player.station?.slug === emisora.slug && (
              <span className="text-sm text-niebla-300" role="status">Señal no disponible por ahora. Intenta en un momento.</span>
            )}
          </div>
        </div>

        {/* Emisoras */}
        <div className="flex flex-col gap-4">
          <RowHeading title="Emisoras" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {stations.map((s, i) => {
              const activa = s.slug === emisora.slug;
              return (
                <Reveal key={s.slug} delay={stagger(i)}>
                  <Tilt className="rounded-xl" max={5}>
                    <button
                      type="button"
                      onClick={() => setElegida(s.slug)}
                      aria-pressed={activa}
                      aria-label={`Escuchar ${s.name}`}
                      className={`group flex w-full flex-col overflow-hidden rounded-xl border bg-noche-900 text-left transition-[border-color,box-shadow] duration-300 ${activa ? "border-oro-500 shadow-[0_0_0_1px_rgb(226_169_39/0.5)]" : "border-white/[0.08] hover:border-white/25"}`}
                    >
                      <span className="relative flex aspect-[16/8] items-end overflow-hidden p-4" style={{ background: s.art }}>
                        <SmartImage src={s.imageUrl} alt="" sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="absolute inset-0 h-full w-full object-cover" />
                        <span className="absolute inset-0 bg-gradient-to-t from-noche-900/85 to-transparent" />
                        <span className="relative font-serif text-2xl font-semibold uppercase">{s.isMain ? "Principal" : s.genre}</span>
                      </span>
                      <span className="flex flex-col gap-1 p-4">
                        <span className="flex items-center gap-2">
                          <span className="titulo text-lg">{s.name}</span>
                          {activa && <Equalizer active={enMarcha} color="#e2a927" className="h-4" />}
                        </span>
                        <span className="text-sm text-niebla-200">{s.description}</span>
                      </span>
                    </button>
                  </Tilt>
                </Reveal>
              );
            })}
          </div>
        </div>

        {/* Programación de hoy */}
        <div className="flex flex-col gap-4">
          <RowHeading title="Programación de hoy" />
          {all.length === 0 ? (
            <p className="text-sm text-niebla-300">No hay programas para hoy.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {all.map((p) => {
                const ahora = current === p;
                return (
                  <li key={`${p.start}-${p.programName}`} className={`flex items-center gap-4 rounded-xl border p-4 ${ahora ? "border-oro-500 bg-oro-500/5" : "border-white/[0.08] bg-noche-900"}`}>
                    <span className="w-14 shrink-0 font-semibold tabular-nums text-oro-400">{p.start}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-niebla-100">{p.programName}</span>
                      {p.host && <span className="block text-sm text-niebla-300">{p.host}</span>}
                    </span>
                    {p.isLive && <span className="rounded-full border border-oro-500/60 px-2 py-0.5 text-[11px] text-oro-300">En vivo</span>}
                    {ahora && <span className="text-[11px] font-semibold uppercase text-oro-400">Ahora</span>}
                  </li>
                );
              })}
            </ul>
          )}
          <Link to="/programacion" className="btn-borde self-start text-xs">
            <CalendarDays size={15} aria-hidden /> Ver la programación de la semana
          </Link>
        </div>
      </section>

      <EmisorasDeTerceros />
    </>
  );
}

/** Esqueleto de /radio: mismo orden que la página (reproductor, emisoras, programación). */
function RadioSkeleton() {
  return (
    <SkeletonRegion label="Cargando la radio">
      <section className="contenedor flex flex-col gap-8 py-10 pt-24">
        <Sk className="h-12 w-72" />
        <span className="flex flex-col gap-4 rounded-2xl border border-white/10 p-8">
          <Sk className="h-7 w-28 rounded-full" />
          <Sk className="h-10 w-3/4" />
          <Sk className="h-5 w-1/2" />
          <Sk className="h-12 w-56 rounded-xl" />
        </span>
        <span className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <span key={i} className="flex flex-col overflow-hidden rounded-xl border border-white/[0.08]">
              <Sk className="aspect-[16/8] rounded-none" />
              <span className="flex flex-col gap-2 p-4">
                <Sk className="h-5 w-1/2" />
                <SkText lines={2} line="h-3" />
              </span>
            </span>
          ))}
        </span>
      </section>
    </SkeletonRegion>
  );
}

// Emisoras de otras organizaciones: cada una tiene su propia página (/emisora/:slug), no se mezclan con las de Luz del Tiempo.
function EmisorasDeTerceros() {
  const { data: emisoras = [] } = useEmisorasPublicas();
  if (!emisoras.length) return null;
  return (
    <section className="contenedor flex flex-col gap-4 pb-14">
      <RowHeading title="Otras emisoras" />
      <p className="-mt-2 text-sm text-niebla-300">Emisoras de otras organizaciones que transmiten con nosotros</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {emisoras.map((e) => (
          <Link key={e.slug} to={`/emisora/${e.slug}`} className="flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-noche-900 transition-colors hover:border-white/25">
            <span className="relative flex aspect-[16/8] items-end overflow-hidden p-4" style={{ background: e.art }}>
              <SmartImage src={e.imageUrl} alt="" sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="absolute inset-0 h-full w-full object-cover" />
              <span className="absolute inset-0 bg-gradient-to-t from-noche-900/85 to-transparent" />
              <span className="relative font-serif text-2xl font-semibold uppercase">{e.genre}</span>
            </span>
            <span className="flex flex-col gap-1 p-4">
              <span className="titulo text-lg">{e.name}</span>
              <span className="text-sm text-niebla-200">{e.description}</span>
              <span className="text-xs text-niebla-300">{e.online ? "En vivo" : "Fuera del aire"}</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
