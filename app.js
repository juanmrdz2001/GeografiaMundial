import { guardarResultado, consultarRanking } from './firebase.js';
'use strict';

// GEOGRAFÍA MUNDIAL — DESAFÍO MUNDIAL

// Cada etapa contiene 3 preguntas fáciles, 2 intermedias y 1 difícil.

// Requiere paises.json junto a index.html, style.css y app.js.

const $ = id => document.getElementById(id);

const SECUENCIA = [1, 1, 1, 2, 2, 3];

const LIMITES = {

    pais: { 1: 1000, 2: 2000, 3: 3000 },

    capital: { 1: 800, 2: 500, 3: 300 }

};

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
let cuestionario = [];
let usadas = new Set();
let multiple = null;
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
    $('round').textContent = `Pregunta ${pregunta + 1}/6 · ${NOMBRES[grado]}`;
    actualizarMarcadores();
    actualizarProgreso();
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
    if (!multiple || respondida || terminado) return;
    respondida = true;
    const acierto = opcion === multiple.correcta;
    const ganados = acierto ? ({ 1: 500, 2: 750, 3: 1000 })[SECUENCIA[pregunta]] : 0;
    if (acierto) { puntos += ganados; aciertos++; } else vidas--;
    for (const b of $('opciones').children) {
        b.disabled = true;
        if (b.dataset.opcion === multiple.correcta) b.classList.add('correcta');
        else if (b === boton) b.classList.add('incorrecta');
    }
    const mensaje = (acierto ? `✅ ¡Correcto! +${ganados.toLocaleString('es-MX')} puntos. ` : '❌ Pierdes una vida. Respuesta: ' + multiple.correcta + '. ') + multiple.explicacion;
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

function tomarPaisFoto(grado) {
    // Conserva la dificultad y evita repetir países de la bolsa.
    const candidatos = bolsas[grado].filter(p => lugares[isoPais(p)]?.length > 0);
    if (!candidatos.length) return null;
    const elegido = candidatos[Math.floor(Math.random() * candidatos.length)];
    bolsas[grado].splice(bolsas[grado].indexOf(elegido), 1);
    const opciones = lugares[isoPais(elegido)];
    lugarActual = opciones[Math.floor(Math.random() * opciones.length)];
    return elegido;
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
        $('question').textContent = `¿Dónde está ${actual.pais}?`;
        // La pregunta de respaldo conserva el objetivo territorial.
        preguntaCapitalTerritorio = false;
        preguntaFotoRespaldo = true;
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

    preguntaElemento.parentNode.insertBefore(contenedor, preguntaElemento);

}

function actualizarProgreso(completadas = pregunta) {

    $('progreso-titulo').textContent = `Etapa ${etapa} · ${completadas} de 6 preguntas`;

    $('progreso-relleno').style.width = `${(completadas / 6) * 100}%`;

    $('progreso-pasos').textContent = SECUENCIA.map((grado, i) => {

        const simbolo = i < completadas ? '✓' : i === completadas ? '●' : '○';

        return `${simbolo} ${NOMBRES[grado]}`;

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

    $('lives').textContent = '❤️'.repeat(vidas) + '🖤'.repeat(MAX_VIDAS - vidas);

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

    limpiarMarcas();

    respondida = false;

    $('next').disabled = true;

    const grado = SECUENCIA[pregunta];

    preguntasTotales++;
    const posicionCiclo = (preguntasTotales - 1) % 10 + 1;
    preguntaFotoRespaldo = false;
    lugarActual = null;
    multiple = null;
    $('panel-opciones').hidden = true;
    $('mapa-marco').hidden = false;
    if (posicionCiclo === 10 && mostrarMultiple(grado)) return;
    map.invalidateSize();
    const candidatoFoto = posicionCiclo === 9 ? tomarPaisFoto(grado) : null;
    preguntaFoto = Boolean(candidatoFoto);
    actual = candidatoFoto || tomarPais(grado);

    if (!actual) {

        finalizar('No hay países disponibles para esta dificultad.');

        return;

    }

    preguntaBandera = posicionCiclo === 7;

    preguntaCapitalTerritorio = posicionCiclo === 8;

    $('level').textContent = `Etapa ${etapa}: ${modo === 'pais' ? 'Países' : 'Capitales'}`;

    $('round').textContent = `Pregunta ${pregunta + 1}/6 · ${NOMBRES[grado]}`;

    actualizarMarcadores();

    actualizarProgreso();

    $('question').textContent = preguntaFoto
        ? '¿En qué país se encuentra este lugar?'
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

    const limite = LIMITES[preguntaBandera || preguntaCapitalTerritorio || preguntaFoto || preguntaFotoRespaldo ? 'pais' : modo][grado];

    $('limit').textContent = `Distancia máxima: ${limite.toLocaleString('es-MX')} km`;

    $('feedback').textContent = pantallaMovil.matches ? 'Toca el mapa para responder. Usa las barras o desliza para navegar.' : 'Haz clic sobre el mapa para responder.';

}

function finalizar(mensaje) {

    terminado = true;
    $('panel-opciones').hidden = true;

    respondida = true;

    $('next').disabled = true;

    $('question').textContent = mensaje;

    $('panel-bandera').style.display = 'none';
    $('panel-foto').hidden = true;

    $('limit').textContent = `Puntuación final: ${puntos.toLocaleString('es-MX')}`;

    guardarRecord();

    $('feedback').textContent = 'Pulsa «Reiniciar partida» para jugar otra vez.';

    actualizarMarcadores();
    registrarResultado();

}

function responder(evento) {

    if (multiple || respondida || terminado || !actual) return;

    respondida = true;

    const grado = SECUENCIA[pregunta];

    const tipoUbicacion = (preguntaBandera || preguntaCapitalTerritorio || preguntaFoto || preguntaFotoRespaldo) ? 'pais' : modo;

    const limite = LIMITES[tipoUbicacion][grado];

    const lat = tipoUbicacion === 'pais' ? actual.latPais : actual.latCapital;

    const lon = tipoUbicacion === 'pais' ? actual.lonPais : actual.lonCapital;

    const respuesta = [evento.latlng.lat, evento.latlng.lng];

    const correcto = [lat, longitudCercana(lon, respuesta[1])];

    const km = Math.round(distanciaKm(...respuesta, ...correcto));

    const acierto = km <= limite;

    const ganados = acierto ? Math.round(1000 * (1 - km / limite)) : 0;

    puntos += ganados;

    if (acierto) aciertos++;

    else vidas--;

    marcas.push(L.circleMarker(respuesta, {

        radius: 9, color: '#2455ff', fillOpacity: 1

    }).addTo(map).bindPopup('Tu respuesta'));

    marcas.push(L.circleMarker(correcto, {

        radius: 9, color: '#12a150', fillOpacity: 1

    }).addTo(map).bindPopup(`Ubicación correcta: ${tipoUbicacion === 'pais' ? actual.pais : actual.capital}`));

    marcas.push(L.polyline([respuesta, correcto], {

        color: '#ffb547', weight: 3, dashArray: '7 7'

    }).addTo(map));

    // Centra el mapa en el tramo corto cuando cruza el antimeridiano.
    if (Math.abs(lon - respuesta[1]) > 180) {
        map.fitBounds(L.latLngBounds([respuesta, correcto]), { padding: [35, 35], maxZoom: 5 });
    }

    $('feedback').textContent = `${acierto ? '✅ ¡Acertaste!' : '❌ Demasiado lejos.'} ` +

        `Error: ${km.toLocaleString('es-MX')} km. +${ganados} puntos.` +

        (acierto ? '' : ` Pierdes una vida. Ubicación correcta: ${tipoUbicacion === 'pais' ? actual.pais : actual.capital + ', ' + actual.pais}.`) +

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

function avanzar() {

    if (!respondida || terminado || vidas === 0) return;

    pregunta++;

    if (pregunta === SECUENCIA.length) {

        etapasCompletadas++;

        puntos += BONO_ETAPA;

        guardarRecord();

        let mensaje = `¡Etapa ${etapa} completada! +${BONO_ETAPA} puntos.`;

        if (etapasCompletadas % 5 === 0 && vidas < MAX_VIDAS) {

            vidas++;

            mensaje += ' ¡Recuperaste una vida!';

        }

        etapa++;

        pregunta = 0;

        // Tras 12 etapas de países pasamos a las capitales.

        // Son 36 países fáciles necesarios; nuestra base contiene 38.

        if (etapa === 13 && modo === 'pais') {

            modo = 'capital';

            prepararBolsas();

            mensaje += ' ¡Ahora comienzan las capitales!';

        }

        // La partida termina tras 12 etapas de países y 12 de capitales.

        if (etapa > 24) {

            finalizar('🏆 ¡Completaste el Desafío Mundial!');

            return;

        }

        mostrarPregunta();

        $('feedback').textContent = mensaje;

        return;

    }

    mostrarPregunta();

}

function reiniciar() {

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
        reiniciar();

    } catch (error) {

        console.error(error);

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

iniciar();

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
