import { css, run } from "uebersicht";

// Si cambiaste el nombre de la carpeta del widget o la ubicación de tus widgets, ajustá estas dos líneas
const CARPETA = "cumpleanos.widget";
const DIR = `$HOME/Library/Application Support/Übersicht/widgets/${CARPETA}`;

const AM = "#FFDD57";
const AZ = "#0E2447";
const FUENTE = `"Bricolage Grotesque", "Avenir Next", "Helvetica Neue", sans-serif`;
const MESES = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
const MESES_LARGO = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];

export const command = `cat "${DIR}/amigos.json" 2>/dev/null || echo "[]"`;
export const refreshFrequency = 10 * 60 * 1000;
export const className = `top: 40px; right: 40px; width: 500px; height: 500px;`;

const formVacio = () => ({
  id: null, nombre: "", fecha: "", yo: false,
  perfil: null, cumple: null, perfilData: null, cumpleData: null,
});

export const initialState = { view: "auto", amigos: [], form: formVacio(), idx: 0, error: "", guardando: false };

export const updateState = (ev, prev) => {
  switch (ev.type) {
    case "UB/COMMAND_RAN": {
      try {
        const lista = JSON.parse(ev.output);
        return Array.isArray(lista) ? { ...prev, amigos: lista } : prev;
      } catch (e) { return prev; }
    }
    case "IR": return { ...prev, view: ev.view, error: "" };
    case "NUEVO": return { ...prev, view: "add", form: formVacio(), error: "" };
    case "EDITAR": {
      const a = ev.amigo;
      return { ...prev, view: "add", error: "", form: {
        id: a.id, nombre: a.nombre, fecha: `${a.dia}/${a.mes}`, yo: !!a.yo,
        perfil: a.perfil || null, cumple: a.cumple || null, perfilData: null, cumpleData: null,
      } };
    }
    case "CAMPO": return { ...prev, error: "", form: { ...prev.form, [ev.campo]: ev.valor } };
    case "ERROR": return { ...prev, error: ev.msg, guardando: false };
    case "GUARDANDO": return { ...prev, guardando: true, error: "" };
    case "GUARDADO": return { ...prev, amigos: ev.amigos, view: "home", form: formVacio(), guardando: false, error: "" };
    case "HOY_SIGUIENTE":
      return ev.idx + 1 < ev.total ? { ...prev, idx: ev.idx + 1 } : { ...prev, view: "home", idx: 0 };
    default: return prev;
  }
};

const diasHasta = (mm, dd, hoy) => {
  let prox = new Date(hoy.getFullYear(), mm - 1, dd);
  if (prox < hoy) prox = new Date(hoy.getFullYear() + 1, mm - 1, dd);
  return Math.round((prox - hoy) / 86400000);
};

const parseFecha = (t) => {
  const m = t.trim().match(/^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.]\d{2,4})?$/);
  if (!m) return null;
  const dia = +m[1], mes = +m[2];
  if (mes < 1 || mes > 12 || dia < 1) return null;
  if (new Date(2000, mes - 1, dia).getMonth() !== mes - 1) return null;
  return { dia, mes };
};

const leerFoto = (file, lado, calidad) => new Promise((ok, fallo) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const c = document.createElement("canvas");
    c.width = c.height = lado;
    const s = Math.min(img.width, img.height);
    c.getContext("2d").drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, lado, lado);
    URL.revokeObjectURL(url);
    ok(c.toDataURL("image/jpeg", calidad));
  };
  img.onerror = fallo;
  img.src = url;
});

const escribirFoto = (ruta, dataUrl) =>
  `printf '%s' '${dataUrl.split(",")[1]}' | base64 -D > "${ruta}"`;
const escribirTexto = (ruta, texto) =>
  `printf '%s' '${btoa(unescape(encodeURIComponent(texto)))}' | base64 -D > "${ruta}"`;

const guardar = (state, dispatch) => {
  const f = state.form;
  const nombre = f.nombre.trim();
  const fecha = parseFecha(f.fecha);
  if (!nombre) return dispatch({ type: "ERROR", msg: "Falta el nombre" });
  if (!fecha) return dispatch({ type: "ERROR", msg: "Escribí la fecha así: 22/12" });

  const id = f.id || Date.now().toString(36);
  const sello = Date.now().toString(36);
  const carpeta = `${DIR}/fotos`;
  const cmds = [`mkdir -p "${carpeta}"`];
  const previo = state.amigos.find((a) => a.id === id);
  let perfil = f.perfil, cumple = f.cumple;

  if (f.perfilData) {
    perfil = `${id}-p-${sello}.jpg`;
    cmds.push(escribirFoto(`${carpeta}/${perfil}`, f.perfilData));
    if (previo && previo.perfil) cmds.push(`rm -f "${carpeta}/${previo.perfil}"`);
  }
  if (f.cumpleData) {
    cumple = `${id}-c-${sello}.jpg`;
    cmds.push(escribirFoto(`${carpeta}/${cumple}`, f.cumpleData));
    if (previo && previo.cumple) cmds.push(`rm -f "${carpeta}/${previo.cumple}"`);
  }

  const resto = state.amigos
    .filter((a) => a.id !== id)
    .map((a) => (f.yo ? { ...a, yo: false } : a));
  const amigos = [...resto, { id, nombre, dia: fecha.dia, mes: fecha.mes, perfil, cumple, yo: !!f.yo }];
  cmds.push(escribirTexto(`${DIR}/amigos.json`, JSON.stringify(amigos)));

  dispatch({ type: "GUARDANDO" });
  run(cmds.join(" && "))
    .then(() => dispatch({ type: "GUARDADO", amigos }))
    .catch(() => dispatch({ type: "ERROR", msg: "No pude guardar. Revisá la ruta de la carpeta." }));
};

const eliminar = (state, dispatch) => {
  const id = state.form.id;
  const a = state.amigos.find((x) => x.id === id);
  if (!a) return;
  const amigos = state.amigos.filter((x) => x.id !== id);
  const cmds = [];
  if (a.perfil) cmds.push(`rm -f "${DIR}/fotos/${a.perfil}"`);
  if (a.cumple) cmds.push(`rm -f "${DIR}/fotos/${a.cumple}"`);
  cmds.push(escribirTexto(`${DIR}/amigos.json`, JSON.stringify(amigos)));
  dispatch({ type: "GUARDANDO" });
  run(cmds.join(" && "))
    .then(() => dispatch({ type: "GUARDADO", amigos }))
    .catch(() => dispatch({ type: "ERROR", msg: "No pude eliminar." }));
};

const onda = (r, n, amp) => {
  let d = "";
  for (let i = 0; i <= 120; i++) {
    const t = (i / 120) * 2 * Math.PI;
    const rr = r + amp * Math.sin(n * t);
    d += (i ? "L" : "M") + (50 + rr * Math.cos(t)).toFixed(2) + " " + (50 + rr * Math.sin(t)).toFixed(2);
  }
  return d + "Z";
};
const ONDA = onda(43, 12, 2.4);

const panel = {
  position: "relative", boxSizing: "border-box", width: 500, height: 500, overflow: "hidden",
  padding: "22px 32px", color: "#fff", fontFamily: FUENTE, borderRadius: 28,
  background: "rgba(22, 42, 66, 0.38)",
  backdropFilter: "blur(28px) saturate(150%)", WebkitBackdropFilter: "blur(28px) saturate(150%)",
  border: "1px solid rgba(255,255,255,0.16)", boxShadow: "0 20px 50px rgba(0,0,0,0.25)",
};
const barra = {
  display: "flex", alignItems: "center", justifyContent: "space-between", height: 49,
  padding: "0 14px",
};
const btnBarra = { width: 34, textAlign: "center", color: AM, fontSize: 26, fontWeight: 700, cursor: "pointer", userSelect: "none" };
const tituloBarra = { color: AM, fontSize: 28, fontWeight: 800, letterSpacing: 0.5 };

const campo = css`
  box-sizing: border-box; width: 100%; height: 36px; border: 0; outline: none;
  border-radius: 999px; padding: 0 16px; color: #fff; font: 600 16px ${FUENTE};
  background: rgba(8, 30, 74, 0.62);
  &::placeholder { color: rgba(255,255,255,0.35); }
  &:focus { box-shadow: 0 0 0 2px ${AM}; }
`;
const etiqueta = { fontSize: 21, fontWeight: 700, margin: "0 0 5px" };

const Barra = ({ izq, titulo, der }) => (
  <div style={barra}>
    <div style={btnBarra} onClick={izq && izq.fn}>{izq ? izq.t : ""}</div>
    <div style={tituloBarra}>{titulo}</div>
    <div style={btnBarra} onClick={der && der.fn}>{der ? der.t : ""}</div>
  </div>
);

const Circulo = ({ a, tam }) => (
  <div style={{
    position: "relative", width: tam, height: tam, borderRadius: "50%", overflow: "hidden", flexShrink: 0,
    background: "rgba(0,38,98,0.8)", color: AM, fontWeight: 800, fontSize: tam * 0.45,
    display: "flex", alignItems: "center", justifyContent: "center",
  }}>
    {a.nombre[0]}
    {(a.perfil || a.cumple) && (
      <img src={`${CARPETA}/fotos/${a.perfil || a.cumple}`}
        onError={(e) => { e.target.style.display = "none"; }}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
    )}
  </div>
);

const textoDias = (d) => (d === 0 ? "hoy" : d === 1 ? "mañana" : `en ${d} días`);

const Casilla = ({ rotulo, actual, nuevo, onFoto }) => (
  <label style={{ display: "block", cursor: "pointer", textAlign: "center" }}>
    <div style={{
      position: "relative", width: 81, height: 81, borderRadius: 10, overflow: "hidden",
      background: "rgba(8, 30, 74, 0.62)", display: "flex", alignItems: "center",
      justifyContent: "center", color: AM, fontSize: 30, fontWeight: 700,
    }}>
      +
      {(nuevo || actual) && (
        <img src={nuevo || `${CARPETA}/fotos/${actual}`}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
      )}
    </div>
    <div style={{ fontSize: 14, marginTop: 5 }}>{rotulo}</div>
    <input type="file" accept="image/*" style={{ display: "none" }} onChange={onFoto} />
  </label>
);

export const render = (state, dispatch) => {
  const ahora = new Date();
  const hoy0 = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  const lista = (state.amigos || [])
    .map((a) => ({ ...a, dias: diasHasta(a.mes, a.dia, hoy0) }))
    .sort((x, y) => x.dias - y.dias);
  const cumplenHoy = lista.filter((a) => a.dias === 0);
  const vista = state.view === "auto" ? (cumplenHoy.length ? "hoy" : "home") : state.view;

  if (vista === "hoy") {
    const a = cumplenHoy[state.idx % cumplenHoy.length];
    const foto = a.cumple || a.perfil;
    return (
      <div style={panel} onClick={() => dispatch({ type: "HOY_SIGUIENTE", idx: state.idx, total: cumplenHoy.length })}>
        <div style={{
          position: "absolute", inset: "31px 31px 29px 31px", borderRadius: 20, overflow: "hidden",
          background: "rgba(0,38,98,0.8)", display: "flex", alignItems: "center", justifyContent: "center",
          color: AM, fontSize: 160, fontWeight: 800,
        }}>
          {a.nombre[0]}
          {foto && (
            <img src={`${CARPETA}/fotos/${foto}`} onError={(e) => { e.target.style.display = "none"; }}
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
          )}
          <div style={{
            position: "absolute", left: 0, right: 0, bottom: 0, height: 190,
            background: "linear-gradient(to top, rgba(8,28,74,0.96), rgba(8,28,74,0))",
          }} />
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 22, textAlign: "center" }}>
            <div style={{ fontSize: 22, fontWeight: 500 }}>{a.dia} de {MESES_LARGO[a.mes - 1]}</div>
            <div style={{ fontSize: 36, fontWeight: 800, color: AM, lineHeight: 1.15 }}>
              {a.yo ? "Hoy es tu cumple!" : `Hoy cumple ${a.nombre}!`}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (vista === "add") {
    const f = state.form;
    const set = (campoNombre) => (e) => dispatch({ type: "CAMPO", campo: campoNombre, valor: e.target.value });
    const subir = (clave, lado, calidad) => async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        dispatch({ type: "CAMPO", campo: clave, valor: await leerFoto(file, lado, calidad) });
      } catch (err) {
        dispatch({ type: "ERROR", msg: "No pude abrir esa foto" });
      }
      e.target.value = "";
    };
    return (
      <div style={{ ...panel, paddingTop: 26 }}>
        <Barra izq={{ t: "<", fn: () => dispatch({ type: "IR", view: "home" }) }} titulo={f.id ? "EDITAR" : "AÑADIR"} />
        <div style={{ padding: "24px 26px 0" }}>
          <div style={etiqueta}>Nombre</div>
          <input className={campo} value={f.nombre} onInput={set("nombre")} />
          <div style={{ ...etiqueta, marginTop: 16 }}>Cumple el...</div>
          <input className={campo} value={f.fecha} placeholder="22/12" onInput={set("fecha")} />
          <div style={{ ...etiqueta, marginTop: 16 }}>Cargar fotos</div>
          <div style={{ display: "flex", gap: 28, alignItems: "flex-start" }}>
            <Casilla rotulo="perfil" actual={f.perfil} nuevo={f.perfilData} onFoto={subir("perfilData", 240, 0.85)} />
            <Casilla rotulo="cumpleaños" actual={f.cumple} nuevo={f.cumpleData} onFoto={subir("cumpleData", 480, 0.8)} />
            <div
              onClick={() => dispatch({ type: "CAMPO", campo: "yo", valor: !f.yo })}
              style={{
                marginLeft: "auto", marginTop: 4, cursor: "pointer", userSelect: "none", fontSize: 14, fontWeight: 700,
                padding: "6px 12px", borderRadius: 999,
                border: `1.5px solid ${AM}`, background: f.yo ? AM : "transparent", color: f.yo ? AZ : AM,
              }}>
              Es mi cumple
            </div>
          </div>
        </div>
        <div style={{
          position: "absolute", left: 58, right: 58, bottom: 26, display: "flex",
          alignItems: "center", justifyContent: "space-between",
        }}>
          <div style={{ fontSize: 14, color: "#ff9a9a", fontWeight: 600 }}>
            {state.error || (f.id ? (
              <span style={{ color: "rgba(255,255,255,0.7)", cursor: "pointer", textDecoration: "underline" }}
                onClick={() => eliminar(state, dispatch)}>Eliminar</span>
            ) : "")}
          </div>
          <div style={{ color: AM, fontSize: 22, fontWeight: 800, cursor: "pointer", opacity: state.guardando ? 0.5 : 1 }}
            onClick={() => !state.guardando && guardar(state, dispatch)}>
            {state.guardando ? "GUARDANDO..." : "GUARDAR"}
          </div>
        </div>
      </div>
    );
  }

  const yo = lista.find((a) => a.yo);
  const destacado = yo || lista[0];
  const resto = lista.filter((a) => a !== destacado).slice(0, 3);
  const editar = (a) => () => dispatch({ type: "EDITAR", amigo: a });

  return (
    <div style={panel}>
      <Barra titulo="PRÓXIMO" der={{ t: "+", fn: () => dispatch({ type: "NUEVO" }) }} />
      {!destacado && (
        <div style={{ marginTop: 120, textAlign: "center", fontSize: 18, lineHeight: 1.4 }}>
          Todavía no hay cumpleaños.<br />
          <span style={{ color: AM, fontWeight: 700 }}>Tocá + para añadir el primero.</span>
        </div>
      )}
      {destacado && (
        <div style={{ marginTop: 28 }}>
          <div style={{ textAlign: "center", cursor: "pointer" }} onClick={editar(destacado)}>
            <div style={{ position: "relative", width: 88, height: 88, margin: "0 auto" }}>
              <div style={{ position: "absolute", inset: 7 }}><Circulo a={destacado} tam={74} /></div>
              <svg viewBox="0 0 100 100" style={{ position: "absolute", inset: 0 }}>
                <path d={ONDA} fill="none" stroke={AM} strokeWidth="3.2" strokeLinejoin="round" />
              </svg>
            </div>
            <div style={{ color: AM, fontSize: 24, fontWeight: 800, marginTop: 8 }}>
              {destacado.yo ? "Tu cumpleaños" : destacado.nombre}
            </div>
            <div style={{ fontSize: 20, fontWeight: 500, display: "flex", justifyContent: "center", gap: 14 }}>
              <span>{destacado.dia} {MESES[destacado.mes - 1][0].toUpperCase() + MESES[destacado.mes - 1].slice(1)}</span>
              <span>★</span>
              <span>{destacado.dias === 0 ? "hoy" : `${destacado.dias} días`}</span>
            </div>
          </div>
          <div style={{ height: 1, background: "rgba(255,255,255,0.7)", margin: "18px 0 18px" }} />
          {resto.map((a) => (
            <div key={a.id} onClick={editar(a)}
              style={{ display: "flex", alignItems: "center", gap: 24, height: 53, marginBottom: 21, cursor: "pointer" }}>
              <Circulo a={a} tam={53} />
              <div>
                <div style={{ color: AM, fontSize: 22, fontWeight: 800, lineHeight: 1.15 }}>{a.nombre}</div>
                <div style={{ fontSize: 16 }}>{a.dia} {MESES[a.mes - 1]}</div>
              </div>
              <div style={{
                marginLeft: "auto", background: AM, color: AZ, fontSize: 16, fontWeight: 700,
                padding: "7px 15px", borderRadius: 999,
              }}>{textoDias(a.dias)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
