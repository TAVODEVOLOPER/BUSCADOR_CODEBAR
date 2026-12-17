## v1.29.1
- Buscar por Ruta: el script de Google no enviaba la columna ROUTE_CODES a la app; ahora sí (CC_COLUMNAS). Hay que pegar el apps-script.gs nuevo y publicar una versión nueva.

## v1.29.0
- Biblioteca de PDF: botón Actualizar (trae al momento los PDF nuevos de Drive) y actualización automática al abrirla. El índice del script se renueva cada 5 minutos en vez de cada 30.
- La limpieza del Sheet también quita ENTRADA_ALM_BW y SALIDA_ALM_BW (el almacén ya no está en la app).
- Conexionado rehecho: lista de cables tendidos (o una lista de trabajo) con filtros 0 %, 50 % y 100 %; al tocar un cable se abre su tarjeta con las puntas From y To para rellenar marca de campo, fecha, status y observación. El avance sube a 50 % o 100 % según las puntas conectadas.
- Nuevos sistemas FDS, HVAC y Procesos (tabla maestra) con las 6 etapas de campo, tag de equipo, tag de cable, nº de serie y observaciones.
- Interruptor Ver / Editar, botón flotante (acciones, buscar, sincronizar) y menú lateral con los sistemas.
- Cargar tablas (solo administrador): desde la carpeta CableScan_Tablas de Drive o con el Excel desde el móvil (Cableado, Schedule, Working y Maestra).
- Apps Script: el módulo nuevo va dentro de apps-script.gs. No toca tus pestañas de cables, notas, fotos, PDF ni almacén.


## v1.28.1
- Equipo, Ruta y Avanzada buscan solo en la tabla CC_SCHEDULE de todo el proyecto (la descargan si falta). Cable conserva el botón Mi tabla / Todo el proyecto. Los botones del Resumen siguen abriendo Avanzada sobre tu tabla.

## v1.28.0
- Buscar usa por defecto "Todo el proyecto" (todas las disciplinas) en los tres buscadores; Mi tabla solo tiene instrumentación. Orden: INS primero, luego por nivel de segregación (1A, 1B, 2, 3...).
- Se quitaron del menú Informe semanal, Resumen semanal, Detalle (grupo Sistemas) y Almacén.

## v1.27.1
- La app abre en Buscar de Cableado.
- Búsqueda por ruta: ordenada por Discipline (INS primero) y Level (segregación), con encabezado por grupo; la tarjeta ya no muestra la ruta.

## v1.27.0: buscadores prediseñados en Cableado
- Buscar tiene 4 modos: **Cable** (por tag), **Equipo** (From/To: lista de cables que salen o llegan, con selector de qué datos mostrar), **Ruta** (cables que pasan por una bandeja o transit, según ROUTE_CODES) y **Avanzada** (el buscador por columnas de siempre).
- Archivo nuevo: `buscar.js` (súbelo junto a los demás).
- Informe semanal: se quitaron las horas hombre (HH). La app ya no lee la hoja BD_HH.

## v1.26.0: Informe semanal por sistema (desde tu Excel INFORME_SEMANAL)
- Sistemas > Informe semanal. El administrador pulsa "Cargar INFORME_SEMANAL.xlsx" (con la semana elegida en MENU y el archivo guardado con Excel). La app lee solo HISTORIAL_TABLAS (historial y metas), RESUMEN_SEMANAL (informe de la semana con acumulado, HH y personal) y BD_HH (horas por semana y sistema).
- Se guarda en la pestaña APP_INFORME del Sheet. Cada carga sustituye el historial y añade o sustituye el informe completo de esa semana; las demás semanas se conservan.
- Para quien tenga la columna `sistemas` en PERSONAL, el informe solo sale si incluye INFORME. Vacío = todo.
- v1.25.2: no se acepta el mismo tag dos veces seguidas al escanear; botón Enviar a Google Sheet en Escanear; Resumen de Cableado solo con el reporte de la última semana.
