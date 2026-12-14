// Cine Las Tipas Paraná: el sitio (una sola web para todos sus cines) arma la cartelera pidiendo datos a su API.
// La API exige un encabezado propio de la web, así que se abre la página y se reusa el que ella manda.
import { launchBrowser } from "../util.js";

const URL = "https://lastipascinemas.com.ar/";
const CINEMA = { id: "lastipas", name: "Cine Las Tipas", city: "Paraná", address: "Shopping Paso del Paraná, Corrientes y San Lorenzo", url: URL };
const LANGUAGES = { Subtitulado: "Subtitulada", Doblado: "Castellano" };

// Una función puede venderse en varios modos (p. ej. "3D" y "3D + 4D" en la misma sala): se muestra el básico.
export function parseShowtimes(title, data) {
  return data
    .filter((f) => f.is_active)
    .map((f) => ({
      title,
      // show_date y start_time son la fecha y hora locales reales (una trasnoche cae en el día siguiente).
      date: f.show_date,
      time: f.start_time.slice(0, 5),
      format: [...f.functionModes].sort((a, b) => a.formats.length - b.formats.length)[0]?.name ?? "2D",
      language: LANGUAGES[f.language?.name] ?? f.language?.name ?? "",
    }));
}

export default async function lastipas() {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    const esperada = page.waitForResponse((r) => r.url().endsWith("/showtimes/get-showtimes") && r.request().method() === "GET", { timeout: 30000 });
    esperada.catch(() => {}); // si goto falla, que no quede un rechazo sin manejar
    await page.goto(URL, { waitUntil: "domcontentloaded" });
    const res = await esperada;
    const api = res.url().replace("/showtimes/get-showtimes", "");
    const client = (await res.request().allHeaders())["x-client-platform"];
    const get = async (path) => {
      const r = await page.request.get(api + path, { headers: { "x-client-platform": client, referer: URL } });
      if (!r.ok()) throw new Error(`la API respondió ${r.status()} en ${path}`);
      return r.json();
    };

    const sala = (await get("/cinema-branches/get-all-cinemas")).find((c) => /paran[aá]/i.test(c.name));
    if (!sala) throw new Error("Paraná no figura en la lista de cines");
    // La lista es de todos los cines del país; los horarios se piden película por película para Paraná.
    const lista = (await res.json()).data;
    if (!lista?.length) throw new Error("la API devolvió la lista de películas vacía");

    const showtimes = [], movies = [];
    for (const { movie } of lista) {
      const { data } = await get(`/showtimes/get-showtimes/${movie.id}/${sala.id}`);
      const funciones = parseShowtimes(movie.title, data);
      if (!funciones.length) continue;
      showtimes.push(...funciones);
      movies.push({ title: movie.title, poster: movie.imageUrls?.medium ?? null, durationMin: data[0].movie_duration ?? null, rating: movie.classification?.name ?? null });
    }
    // Hay películas en otros cines pero ninguna función acá: Paraná todavía no publicó.
    return { cinema: CINEMA, movies, showtimes, sinCartelera: showtimes.length === 0 };
  } finally {
    await browser.close();
  }
}
