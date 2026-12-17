import { guardarResultado, consultarRanking } from './firebase.js';
'use strict';

// GEOGRAFÍA MUNDIAL — DESAFÍO MUNDIAL

// Cada etapa contiene 10 preguntas: 6 de ubicación, bandera, imagen, cultura y ciudad.

// Requiere paises.json junto a index.html, style.css y app.js.

const $ = id => document.getElementById(id);

const SECUENCIA = [1, 1, 1, 2, 2, 3, 1, 1, 2, 2];
const TIPOS = ["Fácil", "Fácil", "Fácil", "Intermedia", "Intermedia", "Difícil", "Bandera", "Imagen", "Cultura", "Ciudad"];
let aciertosInicioEtapa = 0;
let recordAnterior = 0, bonosRapidez = 0;

const LIMITES = {

    pais: { 1: 1000, 2: 2000, 3: 3000 },

    capital: { 1: 800, 2: 500, 3: 300 }

};

function gradoPregunta() { return pregunta < 6 ? SECUENCIA[pregunta] : 1 + ((etapa - 1) % 3); }

const NOMBRES = { 1: 'Fácil', 2: 'Intermedia', 3: 'Difícil' };

const MAX_VIDAS = 3;

const BONO_ETAPA = 500;

const ETAPAS_POR_BLOQUE = 12; // 38 fáciles permiten 12 etapas sin repetir.

const pantallaMovil = window.matchMedia('(max-width: 760px), (pointer: coarse) and (max-width: 1000px)');
const map = L.map('map', {

    worldCopyJump: false,

    minZoom: pantallaMovil.matches ? 0 : 2,
    zoomSnap: pantallaMovil.matches ? 0.25 : 1,

    maxZoom: 12

}).setView(pantallaMovil.matches ? [15, -85] : [15, 0], pantallaMovil.matches ? 1 : 2);

// Mantiene la capa de OpenStreetMap que ya funciona sin clave API.

L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {

    maxZoom: 19,

    attribution: '&copy; OpenStreetMap contributors'

}).addTo(map);

// Navegación móvil: las barras cambian el centro, no registran respuestas.
const barraNorte = $('mapa-norte');
const barraEste = $('mapa-este');
function sincronizarBarras() {
    const centro = map.getCenter().wrap();
    barraNorte.value = Math.max(-80, Math.min(80, centro.lat));
    barraEste.value = centro.lng;
}
barraNorte.addEventListener('input', () => {
    map.panTo([Number(barraNorte.value), map.getCenter().lng], { animate: false });
});
barraEste.addEventListener('input', () => {
    map.panTo([map.getCenter().lat, Number(barraEste.value)], { animate: false });
});
map.on('moveend zoomend', sincronizarBarras);
function vistaInicialMovil() {
    if (!pantallaMovil.matches) return;
    map.invalidateSize({ pan: false });
    map.fitBounds([[ -56, -168 ], [ 73, -35 ]], { padding: [8, 8], animate: false, maxZoom: 2 });
    sincronizarBarras();
}
pantallaMovil.addEventListener('change', () => {
    map.options.zoomSnap = pantallaMovil.matches ? 0.25 : 1;
    map.setMinZoom(pantallaMovil.matches ? 0 : 2);
    if (!$('mapa-marco').hidden) {
        map.invalidateSize();
        if (pantallaMovil.matches) vistaInicialMovil();
    }
});

let paises = [];

let bolsas = { 1: [], 2: [], 3: [] };

let etapa = 1;

let pregunta = 0;

let vidas = MAX_VIDAS;

let puntos = 0;

let respondida = false;

let terminado = false;

let actual = null;

let marcas = [];

let modo = 'pais';

let etapasCompletadas = 0;

let aciertos = 0;

let preguntasTotales = 0;

let preguntaBandera = false;

let preguntaCapitalTerritorio = false;
let preguntaFoto = false;
let lugarActual = null;
let lugares = {};
const fotosUsadas = new Set();
let cuestionario = [];
let usadas = new Set();
let multiple = null;
let ciudades = [], ciudadActual = null, ciudadesUsadas = new Set();
let reloj = null, inicioReloj = null;
const DURACION = 10000;
function pintarReloj(ms) {
    const segundos = Math.ceil(Math.max(0, ms) / 1000);
    $('reloj-numero').textContent = segundos;
    $('reloj').dataset.color = segundos >= 6 ? 'verde' : segundos >= 4 ? 'amarillo' : 'rojo';
    $('reloj-arco').style.strokeDashoffset = 100 * (1 - Math.max(0, ms) / DURACION);
}
function detenerReloj() { clearInterval(reloj); reloj = null; }
function iniciarReloj() {
    detenerReloj(); inicioReloj = performance.now(); $('reloj').hidden = false;
    pintarReloj(DURACION);
    reloj = setInterval(() => {
        const restante = DURACION - (performance.now() - inicioReloj);
        pintarReloj(restante);
        if (restante <= 0) agotarTiempo();
    }, 50);
}
function tiempoRespuesta() {
    if (inicioReloj === null) return null;
    const ms = performance.now() - inicioReloj;
    if (ms >= DURACION) { agotarTiempo(); return null; }
    detenerReloj(); pintarReloj(DURACION - ms);
    return { segundos: Math.floor(ms / 1000), bono: ms < 4000 ? 100 : ms < 7000 ? 50 : 0 };
}
function agotarTiempo() {
    if (respondida || terminado || bienvenida.open) return;
    detenerReloj(); pintarReloj(0); respondida = true; vidas--;
    let solucion;
    if (multiple) {
        solucion = multiple.correcta;
        for (const b of $('opciones').children) { b.disabled = true; if (b.dataset.opcion === solucion) b.classList.add('correcta'); }
    } else {
        const {lat, lon, nombre} = objetivoUbicacion();
        solucion = nombre;
        const destino = [lat, longitudCercana(lon, map.getCenter().lng)];
        marcas.push(L.circleMarker(destino, {radius:9,color:'#12a150',fillOpacity:1}).addTo(map).bindPopup(solucion));
        map.setView(destino, map.getZoom());
    }
    const mensaje = `⏱ Tiempo agotado · −1 vida · Respuesta: ${solucion}`;
    actualizarMarcadores(); actualizarProgreso(pregunta + 1);
    if (!vidas) { finalizar('¡Fin de la partida!'); if (multiple) $('panel-opciones').hidden = false; if (preguntaFoto) $('panel-foto').hidden = false; }
    else $('next').disabled = false;
    $('feedback').textContent = mensaje;
}


// v4.9: presentación visual independiente de las reglas del juego.
function estiloPregunta(tipo) {
    const titulos = {
        pais: '🌎 LOCALIZA EL PAÍS', bandera: '🌎 LOCALIZA EL PAÍS',
        capital: '🏛️ LOCALIZA LA CAPITAL', ciudad: '🏙️ LOCALIZA LA CIUDAD',
        foto: '📷 LOCALIZA EL LUGAR', cultura: '📚 CULTURA GEOGRÁFICA'
    };
    $('question').dataset.tipo = tipo;
    $('tipo-pregunta').dataset.tipo = tipo;
    $('tipo-pregunta').textContent = titulos[tipo] || '';
    $('tipo-pregunta').hidden = !titulos[tipo];
}

function mostrarMultiple(grado) {
    const disponibles = cuestionario.filter(q => q.grado === grado && !usadas.has(q.id));
    if (!disponibles.length) return false;
    multiple = mezclar(disponibles)[0];
    usadas.add(multiple.id);
    actual = null;
    preguntaBandera = preguntaCapitalTerritorio = preguntaFoto = false;
    $('panel-bandera').style.display = 'none';
    mostrarFoto();
    $('mapa-marco').hidden = true;
    $('panel-opciones').hidden = false;
    $('level').textContent = `Etapa ${etapa}: Cultura geográfica`;
    $('round').textContent = `Pregunta ${pregunta + 1}/10 · ${NOMBRES[grado]}`;
    actualizarMarcadores();
    actualizarProgreso();
    estiloPregunta('cultura');
    $('question').textContent = multiple.pregunta;
    $('limit').textContent = `Selecciona una respuesta · ${({ 1: 500, 2: 750, 3: 1000 })[grado].toLocaleString('es-MX')} puntos`;
    $('feedback').textContent = 'Elige una de las cuatro opciones.';
    $('opciones').replaceChildren();
    mezclar(multiple.opciones).forEach((opcion, i) => {
        const boton = document.createElement('button');
        boton.type = 'button';
        boton.textContent = `${'ABCD'[i]}. ${opcion}`;
        boton.dataset.opcion = opcion;
        boton.addEventListener('click', () => responderMultiple(opcion, boton));
        $('opciones').appendChild(boton);
    });
    return true;
}
function responderMultiple(opcion, boton) {
    if (bienvenida.open || !multiple || respondida || terminado) return;
    const tiempo = tiempoRespuesta(); if (!tiempo) return;
    respondida = true;
    const acierto = opcion === multiple.correcta;
    const ganados = acierto ? ({ 1: 500, 2: 750, 3: 1000 })[gradoPregunta()] : 0;
    if (acierto) { puntos += ganados + tiempo.bono; bonosRapidez += tiempo.bono; aciertos++; } else vidas--;
    for (const b of $('opciones').children) {
        b.disabled = true;
        if (b.dataset.opcion === multiple.correcta) b.classList.add('correcta');
        else if (b === boton) b.classList.add('incorrecta');
    }
    const mensaje = (acierto ? `✅ Correcto · ${ganados} pts + ${tiempo.bono} bono (${tiempo.segundos} s) = ${ganados + tiempo.bono} pts · ` : '❌ Pierdes una vida. Respuesta: ' + multiple.correcta + '. ') + multiple.explicacion;
    $('feedback').textContent = mensaje;
    guardarRecord();
    actualizarMarcadores();
    actualizarProgreso(pregunta + 1);
    if (!vidas) {
        finalizar('¡Fin de la partida!');
        $('panel-opciones').hidden = false;
        $('feedback').textContent = mensaje + ' Pulsa «Reiniciar partida» para jugar otra vez.';
    } else $('next').disabled = false;
}

function descripcionLugar(p) {
    const lugar = lugarActual;
    return lugar?.nombre ? ` Lugar emblemático: ${lugar.nombre}${lugar.ciudad ? ' — ' + lugar.ciudad : ''}, ${p.pais}.` : ` Este lugar se encuentra en ${p.pais}.`;
}
const isoPais = p => String(p.iso || '').toLowerCase();

// v4.8: selección por fotografía, no por dificultad del país.
function tomarPaisFoto(grado) {
    const todos = Object.entries(lugares).flatMap(([iso, lista]) =>
        lista.map(lugar => ({iso, lugar})));
    const disponibles = todos.filter(({lugar}) => !fotosUsadas.has(lugar.archivo));
    const preferidos = disponibles.filter(({lugar}) => lugar.grado === grado);
    const elegido = mezclar(preferidos.length ? preferidos : disponibles)[0];
    if (!elegido) return null;
    lugarActual = elegido.lugar;
    fotosUsadas.add(lugarActual.archivo);
    return paises.find(p => isoPais(p) === elegido.iso) || {
        iso: elegido.iso, pais: elegido.iso === 'hk' ? 'Hong Kong' : elegido.iso.toUpperCase(),
        latPais: lugarActual.lat, lonPais: lugarActual.lon
    };
}

// Un único objetivo para mostrar el límite, responder y revelar al agotarse el tiempo.
function objetivoUbicacion() {
    if (preguntaFoto && lugarActual) return {
        lat: lugarActual.lat, lon: lugarActual.lon, grado: lugarActual.grado,
        limite: LIMITES.pais[lugarActual.grado],
        nombre: `${lugarActual.nombre}${lugarActual.ciudad ? ' — ' + lugarActual.ciudad : ''}, ${actual.pais}`
    };
    const grado = gradoPregunta();
    const tipo = ciudadActual ? 'capital' : (preguntaBandera || preguntaCapitalTerritorio || preguntaFotoRespaldo) ? 'pais' : modo;
    return {grado, limite: LIMITES[tipo][grado],
        lat: tipo === 'pais' ? actual.latPais : actual.latCapital,
        lon: tipo === 'pais' ? actual.lonPais : actual.lonCapital,
        nombre: tipo === 'pais' ? actual.pais : `${actual.capital}, ${actual.pais}`};
}

function mostrarFoto() {
    const panel = $('panel-foto');
    const img = $('imagen-lugar');
    panel.hidden = !preguntaFoto;
    img.onerror = null;
    img.removeAttribute('src');
    if (!preguntaFoto) return;
    const paisFoto = actual;
    img.onerror = () => {
        if (actual !== paisFoto || terminado || respondida || !preguntaFoto) return;
        preguntaFoto = false;
        panel.hidden = true;
        estiloPregunta('pais');
        $('question').textContent = `¿Dónde está ${actual.pais}?`;
        // La pregunta de respaldo conserva el objetivo territorial.
        preguntaCapitalTerritorio = false;
        preguntaFotoRespaldo = true;
        const objetivo = objetivoUbicacion();
        $('round').textContent = `Pregunta ${pregunta + 1}/10 · ${NOMBRES[objetivo.grado]}`;
        $('limit').textContent = `Distancia máxima: ${objetivo.limite.toLocaleString('es-MX')} km`;
        $('level').textContent = `Etapa ${etapa}: Países`;
    };
    img.src = `./imagenes/${lugarActual.archivo}`;
}
let preguntaFotoRespaldo = false;

function mezclar(lista) {

    const copia = [...lista];

    for (let i = copia.length - 1; i > 0; i--) {

        const j = Math.floor(Math.random() * (i + 1));

        [copia[i], copia[j]] = [copia[j], copia[i]];

    }

    return copia;

}

// Ajusta una longitud a la copia del mundo más cercana a la referencia.
function longitudCercana(lon, referencia) {
    return referencia + ((lon - referencia + 180) % 360 + 360) % 360 - 180;
}

function distanciaKm(lat1, lon1, lat2, lon2) {

    const r = Math.PI / 180;

    const a = (lat2 - lat1) * r;

    const b = (longitudCercana(lon2, lon1) - lon1) * r;

    const h = Math.sin(a / 2) ** 2 +

        Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(b / 2) ** 2;

    return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));

}

function limpiarMarcas() {

    marcas.forEach(marca => map.removeLayer(marca));

    marcas = [];

}

function guardarRecord() {

    try {

        const record = Number(localStorage.getItem('geografiaRecord') || 0);

        const nuevo = Math.max(record, puntos);

        localStorage.setItem('geografiaRecord', String(nuevo));

        return nuevo;

    } catch (error) {

        return puntos;

    }

}

function prepararBolsas() {

    bolsas = { 1: [], 2: [], 3: [] };

    for (const grado of [1, 2, 3]) {

        bolsas[grado] = mezclar(paises.filter(p => p.grado === grado));

    }

}

function tomarPais(grado) {

    // Cuando una categoría se agota, se reutiliza en orden aleatorio.

    // Nunca se repite mientras haya países pendientes de esa categoría.

    if (bolsas[grado].length === 0) {

        bolsas[grado] = mezclar(paises.filter(p => p.grado === grado));

    }

    return bolsas[grado].pop() || null;

}

function crearProgreso() {

    if ($('progreso-etapa')) return;

    const contenedor = document.createElement('div');

    contenedor.id = 'progreso-etapa';

    contenedor.style.cssText = 'max-width:700px;margin:12px auto 18px;text-align:center;';

    const titulo = document.createElement('div');

    titulo.id = 'progreso-titulo';

    titulo.style.cssText = 'font-weight:700;margin-bottom:8px;color:#eef5ff;';

    const barra = document.createElement('div');

    barra.style.cssText = 'height:13px;background:#344765;border-radius:999px;overflow:hidden;';

    const relleno = document.createElement('div');

    relleno.id = 'progreso-relleno';

    relleno.style.cssText = 'height:100%;width:0%;background:#2455ff;transition:width .25s;';

    barra.appendChild(relleno);

    const pasos = document.createElement('div');

    pasos.id = 'progreso-pasos';

    pasos.style.cssText = 'font-size:13px;margin-top:7px;color:#b8d2ff;';

    contenedor.append(titulo, barra, pasos);

    const preguntaElemento = $('question');

    preguntaElemento.parentNode.insertBefore(contenedor, $('tipo-pregunta'));

}

function actualizarProgreso(completadas = pregunta) {

    $('progreso-titulo').textContent = `Etapa ${etapa} · ${completadas} de 10 preguntas`;

    $('progreso-relleno').style.width = `${(completadas / 10) * 100}%`;

    $('progreso-pasos').textContent = SECUENCIA.map((grado, i) => {

        const simbolo = i < completadas ? '✓' : i === completadas ? '●' : '○';

        return `${simbolo} ${TIPOS[i]}`;

    }).join('  ·  ');

}

function crearContadorAciertos() {

    if ($('aciertos')) return;

    const contador = document.createElement('div');

    contador.id = 'aciertos';

    contador.style.cssText = 'margin-top:6px;text-align:center;font-size:13px;font-weight:700;color:#86efac;';

    $('level').insertAdjacentElement('afterend', contador);

}

function actualizarAciertos() {

    $('aciertos').textContent = `${aciertos} ${aciertos === 1 ? 'Acierto' : 'Aciertos'}`;

}

function crearIndicadorRecord() {

    if ($('record')) return;

    const indicador = document.createElement('span');

    indicador.id = 'record';

    indicador.style.cssText = 'text-align:center;white-space:nowrap;';

    $('score').insertAdjacentElement('afterend', indicador);

}

function leerRecord() {

    try {

        return Number(localStorage.getItem('geografiaRecord') || 0);

    } catch (error) {

        return 0;

    }

}

function actualizarRecord() {

    const mejor = Math.max(leerRecord(), puntos);

    $('record').textContent = `🏆 Récord: ${mejor.toLocaleString('es-MX')}`;

}

function actualizarMarcadores() {

    $('lives').textContent = `❤️ ${vidas}`;

    $('score').textContent = `${puntos.toLocaleString('es-MX')} puntos`;

    actualizarAciertos();

    actualizarRecord();

}

// Cada ciclo de 10 preguntas añade una pregunta de opción múltiple.

function crearPanelBandera() {

    if ($('panel-bandera')) return;

    const panel = document.createElement('div');

    panel.id = 'panel-bandera';

    panel.style.cssText = 'display:none;text-align:center;margin:10px auto 14px;';

    const imagen = document.createElement('img');

    imagen.id = 'imagen-bandera';

    imagen.alt = 'Bandera del país que debes localizar';

    imagen.onerror = () => { $('feedback').textContent = 'No se pudo cargar la bandera. Comprueba tu conexión a internet.'; };

    imagen.style.cssText = 'display:block;width:160px;max-width:80%;height:auto;min-height:85px;object-fit:contain;margin:0 auto;border:2px solid #dce8ff;border-radius:8px;background:#fff;';

    panel.appendChild(imagen);

    $('question').insertAdjacentElement('afterend', panel);

}

function mostrarBandera() {

    const panel = $('panel-bandera');

    const imagen = $('imagen-bandera');

    if (!panel || !imagen) return;

    const url = actual.bandera || (actual.iso ? `https://flagcdn.com/w160/${actual.iso.toLowerCase()}.png` : '');

    if (preguntaBandera && url) {

        imagen.src = url;

        panel.style.display = 'block';

    } else {

        panel.style.display = 'none';

        imagen.removeAttribute('src');

    }

}

function mostrarPregunta() {
    detenerReloj(); inicioReloj = null; ciudadActual = null;

    limpiarMarcas();

    respondida = false;

    $('next').disabled = true;

    const grado = gradoPregunta();

    preguntasTotales++;
    const posicionCiclo = pregunta + 1;
    preguntaFotoRespaldo = false;
    lugarActual = null;
    multiple = null;
    $('panel-opciones').hidden = true;
    $('mapa-marco').hidden = false;
    if (posicionCiclo === 9 && mostrarMultiple(grado)) { if (!bienvenida.open) iniciarReloj(); return; }
    map.invalidateSize();
    const candidatoFoto = posicionCiclo === 8 ? tomarPaisFoto(grado) : null;
    preguntaFoto = Boolean(candidatoFoto);
    if (posicionCiclo === 10) {
        const disponibles = ciudades.filter(c => c.grado === grado && !ciudadesUsadas.has(c.id));
        ciudadActual = mezclar(disponibles)[0] || null;
        if (ciudadActual) ciudadesUsadas.add(ciudadActual.id);
    }
    actual = ciudadActual ? {pais:ciudadActual.pais, capital:ciudadActual.ciudad, latCapital:ciudadActual.lat, lonCapital:ciudadActual.lon} : candidatoFoto || tomarPais(grado);

    if (!actual) {

        finalizar('No hay países disponibles para esta dificultad.');

        return;

    }

    preguntaBandera = posicionCiclo === 7;

    preguntaCapitalTerritorio = false;

    $('level').textContent = `Etapa ${etapa}: ${modo === 'pais' ? 'Países' : 'Capitales'}`;

    $('round').textContent = `Pregunta ${pregunta + 1}/10 · ${NOMBRES[grado]}`;

    actualizarMarcadores();

    actualizarProgreso();

    estiloPregunta(ciudadActual ? 'ciudad' : preguntaFoto ? 'foto' : preguntaBandera ? 'bandera' : preguntaCapitalTerritorio || modo === 'pais' ? 'pais' : 'capital');
    $('question').textContent = ciudadActual ? `¿Dónde está ${ciudadActual.ciudad}, ${ciudadActual.pais}?` : preguntaFoto
        ? '¿Dónde se encuentra este lugar emblemático?'
        : preguntaBandera

        ? '¿Dónde está el territorio de esta bandera?'

        : preguntaCapitalTerritorio

            ? `¿A qué territorio pertenece la capital ${actual.capital}?`

            : modo === 'pais'

                ? `¿Dónde está ${actual.pais}?`

                : `¿Dónde está ${actual.capital}, ${actual.pais}?`;

    mostrarBandera();
    mostrarFoto();

    // Las preguntas de bandera buscan el país, incluso en etapas de capitales.

    const {limite, grado: gradoReal} = objetivoUbicacion();
    $('round').textContent = `Pregunta ${pregunta + 1}/10 · ${NOMBRES[gradoReal]}`;
    if (preguntaFoto) $('level').textContent = `Etapa ${etapa}: Lugares emblemáticos`;

    $('limit').textContent = `Distancia máxima: ${limite.toLocaleString('es-MX')} km`;

    $('feedback').textContent = pantallaMovil.matches ? 'Toca el mapa para responder. Usa las barras o desliza para navegar.' : 'Haz clic sobre el mapa para responder.';
    if (ciudadActual) $('level').textContent = `Etapa ${etapa}: Ciudades`;
    if (!bienvenida.open) iniciarReloj();

}

function finalizar(mensaje) {
    if (terminado) return;
    detenerReloj();

    terminado = true;
    $('panel-opciones').hidden = true;

    respondida = true;

    $('next').disabled = true;

    estiloPregunta('');
    $('question').textContent = mensaje;

    $('panel-bandera').style.display = 'none';
    $('panel-foto').hidden = true;

    $('limit').textContent = `Puntuación final: ${puntos.toLocaleString('es-MX')}`;

    guardarRecord();

    $('feedback').textContent = 'Pulsa «Reiniciar partida» para jugar otra vez.';

    actualizarMarcadores();
    registrarResultado();
    mostrarResultadoFinal();

}

function responder(evento) {

    if (bienvenida.open || multiple || respondida || terminado || !actual) return;

    const tiempo = tiempoRespuesta(); if (!tiempo) return;
    respondida = true;

    const {limite, lat, lon, nombre} = objetivoUbicacion();

    const respuesta = [evento.latlng.lat, evento.latlng.lng];

    const correcto = [lat, longitudCercana(lon, respuesta[1])];

    const km = Math.round(distanciaKm(...respuesta, ...correcto));

    const acierto = km <= limite;

    const ganados = acierto ? Math.round(1000 * (1 - km / limite)) : 0;

    puntos += ganados + (acierto ? tiempo.bono : 0);

    if (acierto) { aciertos++; bonosRapidez += tiempo.bono; }

    else vidas--;

    marcas.push(L.circleMarker(respuesta, {

        radius: 9, color: '#2455ff', fillOpacity: 1

    }).addTo(map).bindPopup('Tu respuesta'));

    marcas.push(L.circleMarker(correcto, {

        radius: 9, color: '#12a150', fillOpacity: 1

    }).addTo(map).bindPopup(`Ubicación correcta: ${nombre}`));

    marcas.push(L.polyline([respuesta, correcto], {

        color: '#ffb547', weight: 3, dashArray: '7 7'

    }).addTo(map));

    // Centra el mapa en el tramo corto cuando cruza el antimeridiano.
    if (Math.abs(lon - respuesta[1]) > 180) {
        map.fitBounds(L.latLngBounds([respuesta, correcto]), { padding: [35, 35], maxZoom: 5 });
    }

    $('feedback').textContent = `${acierto ? '✅ ¡Acertaste!' : '❌ Demasiado lejos.'} ` +

        ` ${km.toLocaleString('es-MX')} km · ${ganados} pts + ${acierto ? tiempo.bono : 0} bono (${tiempo.segundos} s) = ${ganados + (acierto ? tiempo.bono : 0)} pts.` +

        (acierto ? '' : ` Pierdes una vida. Ubicación correcta: ${nombre}.`) +

        (preguntaBandera ? ` La bandera corresponde a ${actual.pais}.` : '') +

        (preguntaCapitalTerritorio ? ` ${actual.capital} es la capital de ${actual.pais}.` : '') +
        (preguntaFoto ? descripcionLugar(actual) : '');

    guardarRecord();

    actualizarMarcadores();

    actualizarProgreso(pregunta + 1);

    if (vidas === 0) {

        const respuestaFinal = $('feedback').textContent;
        finalizar('¡Fin de la partida!');
        if (preguntaFoto) $('panel-foto').hidden = false;
        $('feedback').textContent = respuestaFinal + ' Pulsa «Reiniciar partida» para jugar otra vez.';

    } else {

        $('next').disabled = false;

    }

}

const resumenEtapa = $('resumen-etapa');
resumenEtapa.addEventListener('cancel', evento => evento.preventDefault());
$('continuar-etapa').addEventListener('click', () => {
    if (!resumenEtapa.open) return;
    resumenEtapa.close();
    if (etapa === 24) {
        finalizar('🏆 ¡Completaste el Desafío Mundial!');
        return;
    }
    etapa++;
    pregunta = 0;
    aciertosInicioEtapa = aciertos;
    if (etapa === 13) { modo = 'capital'; prepararBolsas(); }
    mostrarPregunta();
});

function avanzar() {
    if (!respondida || terminado || vidas === 0 || resumenEtapa.open) return;
    if (pregunta === SECUENCIA.length - 1) {
        detenerReloj();
        etapasCompletadas++;
        puntos += BONO_ETAPA;
        vidas++;
        guardarRecord();
        actualizarMarcadores();
        actualizarProgreso(10);
        $('next').disabled = true;
        $('resumen-titulo').textContent = `🏆 ¡Etapa ${etapa} completada!`;
        $('resumen-aciertos').textContent = `${aciertos - aciertosInicioEtapa}/10`;
        $('resumen-vidas').textContent = `❤️ ${vidas} vidas`;
        $('resumen-puntos').textContent = `${puntos.toLocaleString('es-MX')} pts`;
        $('continuar-etapa').textContent = etapa === 24 ? 'Ver resultado final' : `Continuar a etapa ${etapa + 1}`;
        resumenEtapa.showModal();
        return;
    }
    pregunta++;
    mostrarPregunta();
}

const bienvenida = $('bienvenida');
$('comenzar-juego').addEventListener('click', () => bienvenida.close());
bienvenida.addEventListener('cancel', evento => evento.preventDefault());
bienvenida.addEventListener('close', () => { map.invalidateSize({ pan: false }); if (!respondida && !terminado) iniciarReloj(); });

function reiniciar() {
    detenerReloj(); ciudadesUsadas.clear(); fotosUsadas.clear(); $('reloj').hidden = true;
    if (!bienvenida.open) bienvenida.showModal();

    recordAnterior = leerRecord();
    bonosRapidez = 0;
    aciertosInicioEtapa = 0;
    etapa = 1;

    pregunta = 0;

    vidas = MAX_VIDAS;

    puntos = 0;

    respondida = false;

    terminado = false;

    modo = 'pais';

    etapasCompletadas = 0;

    aciertos = 0;

    preguntasTotales = 0;
    usadas.clear();
    multiple = null;

    preguntaBandera = false;

    preguntaCapitalTerritorio = false;
    preguntaFoto = false;
    preguntaFotoRespaldo = false;
    lugarActual = null;

    prepararBolsas();

    mostrarPregunta();
    vistaInicialMovil();
    if (!bienvenida.open) bienvenida.showModal();

}

async function iniciar() {

    crearProgreso();

    crearContadorAciertos();

    crearIndicadorRecord();

    crearPanelBandera();

    try {

        const respuesta = await fetch('./paises.json', { cache: 'no-store' });

        if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);

        const datos = await respuesta.json();

        if (!Array.isArray(datos)) throw new Error('El archivo no contiene una lista de países.');

        paises = datos.map(p => ({

            ...p,

            grado: Number(p.grado) === 4 ? 3 : Number(p.grado),

            latPais: Number(p.latPais),

            lonPais: Number(p.lonPais),

            latCapital: Number(p.latCapital),

            lonCapital: Number(p.lonCapital)

        })).filter(p =>

            [1, 2, 3].includes(p.grado) &&

            p.pais && p.capital &&

            [p.latPais, p.lonPais, p.latCapital, p.lonCapital].every(Number.isFinite)

        );

        if ([1, 2, 3].some(grado => !paises.some(p => p.grado === grado))) {

            throw new Error('Faltan países de alguna dificultad.');

        }

        try {
            const catalogo = await fetch('./lugares.json', { cache: 'no-store' });
            if (!catalogo.ok) throw new Error(`HTTP ${catalogo.status}`);
            const datosLugares = await catalogo.json();
            if (!datosLugares || typeof datosLugares !== 'object' || Array.isArray(datosLugares)) throw new Error('Catálogo inválido');
            lugares = Object.fromEntries(Object.entries(datosLugares)
                .filter(([iso, lista]) => /^[a-z]{2}$/.test(iso) && Array.isArray(lista))
                .map(([iso, lista]) => [iso, lista.filter(lugar =>
                    lugar && typeof lugar.nombre === 'string' && lugar.nombre.trim() &&
                    typeof lugar.archivo === 'string' &&
                    [1, 2, 3].includes(lugar.grado) &&
                    Number.isFinite(lugar.lat) && Math.abs(lugar.lat) <= 90 &&
                    Number.isFinite(lugar.lon) && Math.abs(lugar.lon) <= 180 &&
                    new RegExp('^' + iso + '[0-9]{2,}\\.jpg$').test(lugar.archivo)
                )]));
        } catch (error) {
            console.warn('No se pudo cargar lugares.json:', error);
        }
        try {
            const r = await fetch('./preguntas.json', { cache: 'no-store' });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const lista = await r.json();
            cuestionario = lista.filter(q => q && [1,2,3].includes(q.grado) && typeof q.pregunta === 'string' && Array.isArray(q.opciones) && q.opciones.length === 4 && new Set(q.opciones).size === 4 && q.opciones.includes(q.correcta) && typeof q.explicacion === 'string');
        } catch (error) { console.warn('No se pudo cargar preguntas.json:', error); }
        try {
            const r = await fetch('./ciudades.json', {cache:'no-store'});
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            ciudades = (await r.json()).filter(c => [1,2,3].includes(c.grado) && c.ciudad && c.pais && Number.isFinite(c.lat) && Number.isFinite(c.lon));
        } catch (error) { console.warn('No se pudo cargar ciudades.json:', error); }
        reiniciar();

    } catch (error) {

        console.error(error);

        estiloPregunta('');
        $('question').textContent = 'No se pudo cargar paises.json';

        $('feedback').textContent = 'Verifica que paises.json esté en la misma carpeta y abre el juego con Live Server.';

        $('next').disabled = true;

    }

}

map.on('click', responder);

$('next').addEventListener('click', avanzar);

$('restart').addEventListener('click', () => {

    if (paises.length) reiniciar();

});


// Ranking independiente de Imperio Hotelero.
const nombreInput = $('jugador');
try { nombreInput.value = localStorage.getItem('geografiaApodo') || ''; } catch {}
nombreInput.addEventListener('change', () => {
    try { localStorage.setItem('geografiaApodo', nombreInput.value.trim()); } catch {}
});
let pendiente = null;
let guardando = false;
function registrarResultado() {
    pendiente = { puntos, etapa: Math.min(etapa, 24), aciertos,
        mes: new Date().toISOString().slice(0, 7) };
    enviarResultado();
}
async function enviarResultado() {
    if (!pendiente || guardando) return;
    const nombre = nombreInput.value.trim();
    if (!nombre) {
        $('estado-ranking').textContent = 'Escribe tu apodo y pulsa Reintentar guardar.';
        $('reintentar-ranking').hidden = false;
        return;
    }
    const resultado = pendiente;
    guardando = true;
    $('estado-ranking').textContent = 'Guardando puntuación...';
    try {
        await guardarResultado(nombre, resultado);
        if (pendiente === resultado) pendiente = null;
        $('estado-ranking').textContent = 'Puntuación registrada. Se conserva tu mejor resultado.';
    } catch (error) {
        console.error(error);
        $('estado-ranking').textContent = 'No se pudo guardar. Puedes reintentar.';
    } finally {
        guardando = false;
        $('reintentar-ranking').hidden = !pendiente;
    }
}
$('reintentar-ranking').addEventListener('click', enviarResultado);
let consulta = 0;
async function mostrarRanking(historico = false) {
    const turno = ++consulta;
    $('tabla-ranking').hidden = false;
    $('titulo-ranking').textContent = historico ? 'Ranking histórico' : 'Ranking mensual (UTC)';
    const cuerpo = $('filas-ranking');
    cuerpo.replaceChildren();
    const mensaje = texto => {
        const fila = cuerpo.insertRow();
        const celda = fila.insertCell();
        celda.colSpan = 4;
        celda.textContent = texto;
    };
    mensaje('Cargando...');
    try {
        const lista = await consultarRanking(historico);
        if (turno !== consulta) return;
        cuerpo.replaceChildren();
        if (!lista.length) mensaje('Todavía no hay puntuaciones.');
        lista.forEach((r, i) => {
            const fila = cuerpo.insertRow();
            [i + 1, r.nombre, Number(r.puntos).toLocaleString('es-MX'), r.etapa]
                .forEach(valor => { fila.insertCell().textContent = String(valor ?? ''); });
        });
    } catch (error) {
        if (turno !== consulta) return;
        console.error(error);
        cuerpo.replaceChildren();
        mensaje('No se pudo consultar el ranking. Intenta de nuevo.');
    }
}
$('ver-ranking').addEventListener('click', () => {
    if (!$('tabla-ranking').hidden) {
        consulta++;
        $('tabla-ranking').hidden = true;
    } else mostrarRanking();
});
$('ranking-mensual').addEventListener('click', () => mostrarRanking());
$('ranking-historico').addEventListener('click', () => mostrarRanking(true));

// v4.7: resumen final y comparación con el récord local al iniciar.
const resultadoFinal = $('resultado-final');
const formato = n => n.toLocaleString('es-MX');
const enlaceJuego = 'https://juanmrdz2001.github.io/GeografiaMundial/';
let textoCompartir = '';
function mostrarResultadoFinal() {
    const victoria = etapasCompletadas === 24;
    const total = Math.min(preguntasTotales, etapasCompletadas === 24 ? 240 : (etapa - 1) * 10 + pregunta + 1);
    const errores = Math.max(0, total - aciertos);
    const efectividad = total ? 100 * aciertos / total : 0;
    const nuevo = puntos > recordAnterior;
    $('final-titulo').textContent = victoria ? '¡Desafío mundial completado!' : '¡Partida finalizada!';
    $('final-icono').textContent = victoria || nuevo ? '🏆' : '🌎';
    $('final-record').textContent = nuevo ? (recordAnterior === 0 ? '¡Tu primer récord personal!' : '¡Nuevo récord personal!') : puntos === recordAnterior ? '¡Igualaste tu récord!' : '¡Inténtalo de nuevo!';
    $('final-diferencia').textContent = nuevo ? (recordAnterior ? `Superaste tu récord por ${formato(puntos - recordAnterior)} puntos` : '¡Ya tienes una marca que superar!') : puntos === recordAnterior ? 'Estás a un punto de superarlo.' : `Te faltaron ${formato(recordAnterior - puntos + 1)} puntos para superarlo.`;
    $('final-puntos').textContent = formato(puntos);
    $('final-etapa').textContent = `${etapa} de 24`;
    $('final-completadas').textContent = etapasCompletadas;
    $('final-aciertos').textContent = `${aciertos} de ${total}`;
    $('final-errores').textContent = errores;
    $('final-efectividad').textContent = `${efectividad.toFixed(1)} %`;
    $('final-barra').value = efectividad;
    $('final-bonos').textContent = `${formato(bonosRapidez)} pts`;
    $('final-anterior').textContent = `${formato(recordAnterior)} pts`;
    $('final-estado').textContent = '';
    textoCompartir = `🌎 ¡Jugué Geografía Mundial!\n🏆 ${formato(puntos)} puntos${nuevo ? ' · ¡Nuevo récord personal!' : ''}\n🎯 ${aciertos}/${total} aciertos · Etapa ${etapa}/24\n¿Puedes superar mi puntuación?`;
    $('final-confeti').replaceChildren();
    if (nuevo || victoria) {
        for (let i = 0; i < 36; i++) {
            const pieza = document.createElement('i');
            pieza.style.cssText = `--x:${Math.random()*100}%;--d:${Math.random()*.7}s;--g:${i*47%360}deg;--tono:${i*67%360}`;
            $('final-confeti').append(pieza);
        }
    }
    resultadoFinal.showModal();
}
$('final-repetir').addEventListener('click', () => { resultadoFinal.close(); reiniciar(); });
$('final-ranking').addEventListener('click', () => { resultadoFinal.close(); mostrarRanking(); $('tabla-ranking').scrollIntoView({block:'start'}); });
$('final-cerrar').addEventListener('click', () => resultadoFinal.close());
$('final-compartir').addEventListener('click', async () => {
    try {
        if (navigator.share) {
            await navigator.share({title:'Geografía Mundial', text:textoCompartir, url:enlaceJuego});
        } else if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(`${textoCompartir}\n${enlaceJuego}`);
            $('final-estado').textContent = '¡Resultado copiado! Pégalo en WhatsApp o Facebook.';
        } else {
            window.prompt('Copia tu resultado para compartirlo:', `${textoCompartir}\n${enlaceJuego}`);
        }
    } catch (error) {
        if (error.name !== 'AbortError') window.prompt('Copia tu resultado para compartirlo:', `${textoCompartir}\n${enlaceJuego}`);
    }
});
iniciar();
