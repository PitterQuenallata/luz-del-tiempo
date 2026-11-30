<icecast>
  <location>Bolivia</location>
  <admin>admin@laluzdeltiempo.org</admin>
  <hostname>${ICECAST_HOSTNAME}</hostname>

  <limits>
    <!-- Oyentes de la emisora + margen para la fuente y las consultas de estado -->
    <clients>${ICE_CLIENTES}</clients>
    <sources>2</sources>
    <queue-size>524288</queue-size>
    <client-timeout>30</client-timeout>
    <header-timeout>15</header-timeout>
    <source-timeout>10</source-timeout>
    <burst-size>65535</burst-size>
  </limits>

  <!-- Solo Liquidsoap publica en este Icecast (el de su emisora); los locutores entran por el harbor de Liquidsoap. -->
  <authentication>
    <source-password>${ICECAST_SOURCE_PASSWORD}</source-password>
    <admin-user>admin</admin-user>
    <admin-password>${ICECAST_ADMIN_PASSWORD}</admin-password>
  </authentication>

  <!-- Límite de oyentes de la emisora (Transmisión → Máximo de oyentes). Se recarga con SIGHUP, sin cortar. -->
  <mount type="normal">
    <mount-name>${ICE_MOUNT}</mount-name>
    <max-listeners>${ICE_MAX_OYENTES}</max-listeners>
  </mount>

  <listen-socket>
    <port>${ICE_PORT}</port>
  </listen-socket>

  <http-headers>
    <header name="Access-Control-Allow-Origin" value="*" />
  </http-headers>

  <fileserve>1</fileserve>

  <paths>
    <basedir>/usr/share/icecast2</basedir>
    <logdir>${ICE_LOGDIR}</logdir>
    <webroot>/usr/share/icecast2/web</webroot>
    <adminroot>/usr/share/icecast2/admin</adminroot>
    <alias source="/" destination="/status.xsl" />
  </paths>

  <logging>
    <accesslog>access.log</accesslog>
    <errorlog>error.log</errorlog>
    <loglevel>3</loglevel>
    <logsize>10000</logsize>
  </logging>

  <security>
    <chroot>0</chroot>
  </security>
</icecast>
