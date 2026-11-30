import { PageBody, PageHeader } from "../components/layout/PageHeader";
import { Seo } from "../components/Seo";

/** Política de privacidad: la web Luz del Tiempo y la app La Luz del Tiempo (la exige Google Play). */
export default function Privacidad() {
  return (
    <>
      <Seo
        title="Política de privacidad · Luz del Tiempo"
        description="Qué datos recoge la web Luz del Tiempo y la app La Luz del Tiempo, para qué se usan y cómo pedir que se borren."
      />
      <PageHeader title="Política de privacidad" subtitle="Qué datos recogemos y para qué" />
      <PageBody>
        <div className="mx-auto flex max-w-3xl flex-col gap-8 text-niebla-200 leading-relaxed">
          <section className="flex flex-col gap-3">
            <h2 className="text-xl font-semibold text-niebla-50">Quiénes somos</h2>
            <p>
              Esta política corresponde al Ministerio Luz del Tiempo, responsable de la página web, de la aplicación móvil
              «La Luz del Tiempo» y de la radio en vivo. Para cualquier consulta sobre tus datos, escríbenos desde la página de{" "}
              <a className="text-oro-400 underline" href="/contacto">Contacto</a>.
            </p>
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-xl font-semibold text-niebla-50">Datos que recogemos</h2>
            <p>
              <strong className="text-niebla-50">Inscripciones a actividades.</strong> Si te inscribes desde la web o la app,
              pedimos tu nombre completo, tu teléfono (con su código de país) y, si quieres, tu correo electrónico. Los usamos solo
              para confirmarte tu lugar y avisarte de la actividad.
            </p>
            <p>
              <strong className="text-niebla-50">Navegación.</strong> La web y la API guardan los datos técnicos mínimos que
              necesita cualquier servidor para funcionar (por ejemplo, la hora de cada petición). No usamos publicidad ni
              rastreadores de terceros para perfilarte.
            </p>
            <p>
              <strong className="text-niebla-50">Radio y video.</strong> Para escuchar la radio la aplicación descarga el audio
              del servidor. No te pedimos cuenta ni datos para escucharla.
            </p>
            <p>
              <strong className="text-niebla-50">Notificaciones de la app.</strong> Para mostrarte avisos, la aplicación crea en
              tu teléfono un código al azar que no dice quién eres, y guarda qué tipos de aviso quieres recibir y cuáles ya
              leíste. Si das permiso de notificaciones, también guardamos el código que entrega Google o Apple para enviarte
              avisos con la app cerrada. Puedes quitar ese permiso cuando quieras desde los ajustes del teléfono.
            </p>
            <p>
              <strong className="text-niebla-50">Lo que la app no hace.</strong> Aparte de las notificaciones (si las aceptas), la
              aplicación no pide permisos del teléfono como ubicación, cámara, contactos o micrófono, y no tiene cuentas de
              usuario para el público.
            </p>
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-xl font-semibold text-niebla-50">Para qué los usamos</h2>
            <p>Solo para organizar las actividades a las que te inscribes y para contactarte sobre ellas. No vendemos ni cedemos tus datos.</p>
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-xl font-semibold text-niebla-50">Cuánto tiempo los guardamos</h2>
            <p>
              Guardamos los datos de inscripción mientras la actividad sea de interés para la organización, y los borramos cuando
              nos lo pidas o cuando ya no los necesitemos.
            </p>
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-xl font-semibold text-niebla-50">Tus derechos</h2>
            <p>
              Puedes pedirnos ver, corregir o borrar tus datos de inscripción escribiéndonos desde la página de{" "}
              <a className="text-oro-400 underline" href="/contacto">Contacto</a>. Te respondemos lo antes posible.
            </p>
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-xl font-semibold text-niebla-50">Menores de edad</h2>
            <p>
              Las inscripciones de menores las hace un adulto responsable, que es quien da el teléfono o el correo de contacto.
            </p>
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-xl font-semibold text-niebla-50">Cambios en esta política</h2>
            <p>Si cambiamos algo importante, lo publicaremos en esta misma página con la fecha de la nueva versión.</p>
            <p className="text-sm text-niebla-400">Última actualización: 30 de noviembre de 2026.</p>
          </section>
        </div>
      </PageBody>
    </>
  );
}
