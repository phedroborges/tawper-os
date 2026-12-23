/** Busca do local pelo nome ("Fazenda Santa Rita"): regras que não dependem do Google (testáveis). */

import { haversineMeters, isCountryCentroid, isValidLatLng, type LatLng } from "./geo";
import { mesmaCidade } from "./geo-busca";
import { foldKey } from "./utils";

export interface PlaceHit extends LatLng {
  nome: string;
  endereco: string;
  cidade?: string;
  uf?: string;
}

/** Palavras que não identificam o lugar: "Usina Colombo" só combina com quem tem "Colombo". */
const GENERICAS = new Set([
  "fazenda", "fazendas", "usina", "usinas", "sitio", "chacara", "estancia", "agropecuaria", "agricola", "agro", "industria", "comercio", "grupo", "empresa", "cooperativa",
  "transportes", "transportadora", "ltda", "eireli", "cia", "companhia", "filho", "filhos", "santa", "santo", "sao", "nossa", "senhora", "dos", "das", "acucar", "alcool", "bioenergia",
]);
const palavras = (text: string) => foldKey(text).split(/[^a-z0-9]+/).filter((w) => w.length >= 3);

/** O achado tem a ver com o nome digitado? O Google devolve rua ou cidade parecida quando não conhece o lugar. */
export function combinaComNome(busca: string, achado: string) {
  const digitadas = palavras(busca);
  const proprias = digitadas.filter((w) => !GENERICAS.has(w));
  const alvo = new Set(palavras(achado));
  return (proprias.length ? proprias : digitadas).some((w) => alvo.has(w));
}

/**
 * Junta os resultados na ordem recebida: tira ponto inválido, nome que não combina e repetido a menos de 300 m.
 * Com UF (e cidade) informadas, o que é de lá vem primeiro; se não houver nada na UF, mostra os de fora.
 */
export function juntarLocais(busca: string, hits: PlaceHit[], onde: { cidade?: string; uf?: string } = {}, max = 6): PlaceHit[] {
  const uf = onde.uf?.trim().toUpperCase();
  const unicos: PlaceHit[] = [];
  for (const hit of hits) {
    if (!isValidLatLng(hit) || isCountryCentroid(hit.lat, hit.lng) || !combinaComNome(busca, `${hit.nome} ${hit.endereco}`)) continue;
    if (unicos.some((u) => haversineMeters(u, hit) < 300)) continue;
    unicos.push(hit);
  }
  const daUf = uf ? unicos.filter((h) => h.uf === uf) : unicos;
  const naCidade = (h: PlaceHit) => Number(Boolean(onde.cidade) && mesmaCidade(h.cidade, onde.cidade));
  return (daUf.length ? daUf : unicos).sort((a, b) => naCidade(b) - naCidade(a)).slice(0, max);
}
