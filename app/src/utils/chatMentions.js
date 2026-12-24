// Acha, no texto de uma resposta do assistente, os lugares e atrações citados
// pelo nome — pra mostrar o mini card mesmo quando o modelo não escreve o
// código [[lugar:..]]/[[atracao:..]] (os modelos grátis esquecem com frequência).

// Tira acentos sem mudar o tamanho do texto (as posições continuam valendo).
const fold = (s) => s.replace(/[’‘]/g, "'").replace(/[À-ÿ]/g, (c) => c.normalize('NFD')[0]);
const norm = (s) => fold(s.replace(/[™®]/g, '')).toLowerCase().trim();

// Como o nome costuma aparecer numa frase: inteiro ou encurtado.
export function aliases(name) {
  const full = name.replace(/[™®]/g, '').trim();
  const short = full.split(/\s+[-–|]\s+|\s*\(|:\s|\s+by\s+/i)[0];
  const list = [full, short];
  for (const n of [full, short]) {
    list.push(n.replace(/^(Disney|Universal)['’]s\s+/i, ''));
    list.push(n.replace(/\s+(Restaurant|Steakhouse|Florida)$/i, ''));
  }
  return [...new Set(list.map(norm))].filter((a) => a.length >= 4);
}

// `catalog`: [{ kind: 'lugar'|'atracao', id, name, isPark }]. Devolve os itens
// citados, na ordem em que aparecem, com os parques por último (são citados
// quase sempre como contexto, e não podem tirar a vaga do restaurante).
export function findMentions(text, catalog) {
  const owners = new Map(); // apelido -> itens que atendem por ele
  for (const item of catalog) {
    for (const alias of aliases(item.name)) {
      if (!owners.has(alias)) owners.set(alias, []);
      owners.get(alias).push(item);
    }
  }

  const original = text.replace(/\[\[[^\]]*\]\]|https?:\/\/\S+/g, ' ');
  let haystack = fold(original).toLowerCase();
  const found = [];
  // Os maiores primeiro, apagando o trecho: "Magic Kingdom" dentro de um nome
  // mais comprido não conta duas vezes.
  for (const alias of [...owners.keys()].sort((a, b) => b.length - a.length)) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'g');
    let match;
    while ((match = re.exec(haystack)) !== null) {
      // Nome próprio começa com maiúscula ("o Prato", não "um prato").
      if (/\p{Ll}/u.test(original[match.index])) continue;
      haystack = haystack.slice(0, match.index) + ' '.repeat(alias.length) + haystack.slice(match.index + alias.length);
      const items = owners.get(alias);
      // Rede com várias unidades (IHOP, Target): sem saber qual é, nenhum card.
      if (items.filter((i) => i.kind === items[0].kind).length === 1) {
        found.push({ ...items[0], at: match.index });
      }
    }
  }
  return found.sort((a, b) => Number(!!a.isPark) - Number(!!b.isPark) || a.at - b.at);
}
