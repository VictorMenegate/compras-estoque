import type { Db } from './db.ts'
export { semear } from './semente.ts'

export function criarTabelas(db: Db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS parametro (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  janela_dias INTEGER NOT NULL DEFAULT 90 CHECK (janela_dias BETWEEN 14 AND 365),
  corte_a INTEGER NOT NULL DEFAULT 80, corte_b INTEGER NOT NULL DEFAULT 95,
  nivel_a REAL NOT NULL DEFAULT 97, nivel_b REAL NOT NULL DEFAULT 94, nivel_c REAL NOT NULL DEFAULT 88,
  fechado_ate TEXT,
  CHECK (corte_a > 0 AND corte_a < corte_b AND corte_b <= 100)
);
INSERT OR IGNORE INTO parametro (id) VALUES (1);

CREATE TABLE IF NOT EXISTS fornecedor (
  id INTEGER PRIMARY KEY, nome TEXT NOT NULL UNIQUE, cnpj TEXT NOT NULL UNIQUE, email TEXT NOT NULL, telefone TEXT NOT NULL,
  prazo_dias INTEGER NOT NULL CHECK (prazo_dias > 0),
  ciclo_dias INTEGER NOT NULL CHECK (ciclo_dias > 0),
  pedido_minimo INTEGER NOT NULL DEFAULT 0 CHECK (pedido_minimo >= 0)
);
CREATE TABLE IF NOT EXISTS item (
  id INTEGER PRIMARY KEY, sku TEXT NOT NULL UNIQUE, nome TEXT NOT NULL, unidade TEXT NOT NULL, categoria TEXT NOT NULL,
  local TEXT NOT NULL DEFAULT '', ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)), criado_em TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS item_fornecedor (
  item_id INTEGER NOT NULL REFERENCES item (id), fornecedor_id INTEGER NOT NULL REFERENCES fornecedor (id),
  multiplo INTEGER NOT NULL DEFAULT 1 CHECK (multiplo > 0), minimo INTEGER NOT NULL DEFAULT 1 CHECK (minimo > 0),
  preferido INTEGER NOT NULL DEFAULT 0 CHECK (preferido IN (0, 1)),
  PRIMARY KEY (item_id, fornecedor_id)
) WITHOUT ROWID;
CREATE UNIQUE INDEX IF NOT EXISTS um_preferido ON item_fornecedor (item_id) WHERE preferido = 1;
CREATE TABLE IF NOT EXISTS preco_historico (
  id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES item (id), fornecedor_id INTEGER NOT NULL REFERENCES fornecedor (id),
  preco INTEGER NOT NULL CHECK (preco > 0), data TEXT NOT NULL, origem TEXT NOT NULL CHECK (origem IN ('cadastro', 'cotacao', 'nota'))
);
CREATE INDEX IF NOT EXISTS preco_por_item ON preco_historico (item_id, fornecedor_id, data);

-- O livro: linha gravada não muda nem some. Correção é outra linha.
CREATE TABLE IF NOT EXISTS movimento (
  id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL REFERENCES item (id), data TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('inicial', 'compra', 'entrada', 'venda', 'consumo', 'perda', 'contagem', 'estorno')),
  qtd INTEGER, contado INTEGER CHECK (contado >= 0), custo INTEGER CHECK (custo >= 0),
  estorno_de INTEGER UNIQUE REFERENCES movimento (id),
  documento TEXT NOT NULL DEFAULT '', autor TEXT NOT NULL, criado_em TEXT NOT NULL,
  CHECK ((tipo = 'contagem') = (contado IS NOT NULL)), CHECK ((contado IS NULL) = (qtd IS NOT NULL)),
  CHECK ((tipo = 'estorno') = (estorno_de IS NOT NULL)),
  CHECK (qtd IS NULL OR (tipo IN ('venda', 'consumo', 'perda') AND qtd < 0) OR (tipo IN ('inicial', 'compra', 'entrada') AND qtd > 0) OR (tipo = 'estorno' AND qtd <> 0))
);
CREATE INDEX IF NOT EXISTS movimento_por_data ON movimento (item_id, data);
CREATE TRIGGER IF NOT EXISTS livro_sem_alteracao BEFORE UPDATE ON movimento BEGIN SELECT RAISE(ABORT, 'O livro não aceita alteração'); END;
CREATE TRIGGER IF NOT EXISTS livro_sem_exclusao BEFORE DELETE ON movimento BEGIN SELECT RAISE(ABORT, 'O livro não aceita exclusão'); END;
-- O que se calcula a partir do livro. Pode ser refeito inteiro a qualquer hora.
CREATE TABLE IF NOT EXISTS posicao (
  movimento_id INTEGER PRIMARY KEY REFERENCES movimento (id), qtd INTEGER NOT NULL, valor INTEGER NOT NULL,
  saldo_qtd INTEGER NOT NULL CHECK (saldo_qtd >= 0), saldo_valor INTEGER NOT NULL, medio REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS solicitacao (
  id INTEGER PRIMARY KEY, solicitante TEXT NOT NULL, observacao TEXT NOT NULL DEFAULT '', criada_em TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'cotando', 'atendida', 'cancelada'))
);
CREATE TABLE IF NOT EXISTS solicitacao_item (
  solicitacao_id INTEGER NOT NULL REFERENCES solicitacao (id), item_id INTEGER NOT NULL REFERENCES item (id),
  qtd INTEGER NOT NULL CHECK (qtd > 0), PRIMARY KEY (solicitacao_id, item_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS cotacao (
  id INTEGER PRIMARY KEY, solicitacao_id INTEGER NOT NULL REFERENCES solicitacao (id), criada_em TEXT NOT NULL, fechada_em TEXT,
  status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'fechada', 'cancelada'))
);
CREATE UNIQUE INDEX IF NOT EXISTS uma_cotacao_aberta ON cotacao (solicitacao_id) WHERE status = 'aberta';
CREATE TABLE IF NOT EXISTS cotacao_fornecedor (
  cotacao_id INTEGER NOT NULL REFERENCES cotacao (id), fornecedor_id INTEGER NOT NULL REFERENCES fornecedor (id),
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'respondida', 'recusada')),
  prazo_dias INTEGER, frete INTEGER NOT NULL DEFAULT 0 CHECK (frete >= 0), PRIMARY KEY (cotacao_id, fornecedor_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS cotacao_preco (
  cotacao_id INTEGER NOT NULL, fornecedor_id INTEGER NOT NULL, item_id INTEGER NOT NULL REFERENCES item (id),
  preco INTEGER NOT NULL CHECK (preco > 0), escolhido INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (cotacao_id, fornecedor_id, item_id), FOREIGN KEY (cotacao_id, fornecedor_id) REFERENCES cotacao_fornecedor (cotacao_id, fornecedor_id)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS ordem (
  id INTEGER PRIMARY KEY, fornecedor_id INTEGER NOT NULL REFERENCES fornecedor (id), cotacao_id INTEGER REFERENCES cotacao (id),
  criada_em TEXT NOT NULL, enviada_em TEXT, prevista TEXT, prazo_dias INTEGER, frete INTEGER NOT NULL DEFAULT 0 CHECK (frete >= 0),
  status TEXT NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'enviada', 'parcial', 'recebida', 'encerrada', 'cancelada')),
  CHECK (status IN ('rascunho', 'cancelada') OR (enviada_em IS NOT NULL AND prevista IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS ordem_por_status ON ordem (status, fornecedor_id);
CREATE TABLE IF NOT EXISTS ordem_item (
  id INTEGER PRIMARY KEY, ordem_id INTEGER NOT NULL REFERENCES ordem (id), item_id INTEGER NOT NULL REFERENCES item (id),
  qtd INTEGER NOT NULL CHECK (qtd > 0), preco INTEGER NOT NULL CHECK (preco > 0), UNIQUE (ordem_id, item_id)
);
CREATE INDEX IF NOT EXISTS ordem_item_por_item ON ordem_item (item_id);
CREATE TABLE IF NOT EXISTS recebimento (
  id INTEGER PRIMARY KEY, ordem_id INTEGER NOT NULL REFERENCES ordem (id), nota TEXT NOT NULL, frete INTEGER NOT NULL DEFAULT 0,
  recebido_em TEXT NOT NULL, conferente TEXT NOT NULL, estornado_em TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS nota_uma_vez ON recebimento (ordem_id, nota) WHERE estornado_em IS NULL;
CREATE TABLE IF NOT EXISTS recebimento_item (
  recebimento_id INTEGER NOT NULL REFERENCES recebimento (id), ordem_item_id INTEGER NOT NULL REFERENCES ordem_item (id),
  qtd_nota INTEGER NOT NULL, qtd_contada INTEGER NOT NULL, qtd_avariada INTEGER NOT NULL, preco_nota INTEGER NOT NULL,
  qtd_entrada INTEGER NOT NULL, movimento_id INTEGER REFERENCES movimento (id), PRIMARY KEY (recebimento_id, ordem_item_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS recebido_por_linha ON recebimento_item (ordem_item_id);
CREATE TABLE IF NOT EXISTS divergencia (
  id INTEGER PRIMARY KEY, recebimento_id INTEGER NOT NULL REFERENCES recebimento (id), ordem_item_id INTEGER NOT NULL REFERENCES ordem_item (id),
  tipo TEXT NOT NULL CHECK (tipo IN ('falta', 'avaria', 'sobra', 'preco')), qtd INTEGER NOT NULL, valor INTEGER NOT NULL,
  resolucao TEXT CHECK (resolucao IN ('credito', 'reposicao', 'aceita', 'devolvida')), resolvida_em TEXT
);
CREATE INDEX IF NOT EXISTS divergencia_por_linha ON divergencia (ordem_item_id);
-- Recebido e pendente saem dos recebimentos válidos; estornar um deles não exige desfazer contador nenhum.
CREATE VIEW IF NOT EXISTS ordem_linha AS
SELECT x.*, MAX(0, x.qtd - x.recebida - x.baixada) AS pendente FROM (
  SELECT oi.*,
    COALESCE((SELECT SUM(ri.qtd_entrada) FROM recebimento_item ri JOIN recebimento r ON r.id = ri.recebimento_id
      WHERE ri.ordem_item_id = oi.id AND r.estornado_em IS NULL), 0) AS recebida,
    COALESCE((SELECT SUM(d.qtd) FROM divergencia d JOIN recebimento r ON r.id = d.recebimento_id
      WHERE d.ordem_item_id = oi.id AND r.estornado_em IS NULL AND d.resolucao = 'credito' AND d.tipo IN ('falta', 'avaria')), 0) AS baixada
  FROM ordem_item oi) x;

CREATE TABLE IF NOT EXISTS contagem (
  id INTEGER PRIMARY KEY, nome TEXT NOT NULL, responsavel TEXT NOT NULL, criada_em TEXT NOT NULL, fechada_em TEXT,
  status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'fechada', 'cancelada'))
);
CREATE TABLE IF NOT EXISTS contagem_item (
  contagem_id INTEGER NOT NULL REFERENCES contagem (id), item_id INTEGER NOT NULL REFERENCES item (id),
  contado INTEGER CHECK (contado >= 0), contado_em TEXT, movimento_id INTEGER REFERENCES movimento (id), PRIMARY KEY (contagem_id, item_id)
) WITHOUT ROWID;
`)
}
