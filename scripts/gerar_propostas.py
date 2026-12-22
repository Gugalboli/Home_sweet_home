"""Propostas de design de interiores para o menu "Disposição" do site (site/propostas/propostas.json).

Cada proposta tem um arranjo no MESMO formato do menu Objetos e das versões compartilhadas (worker/index.js):
    { versao, descricao, objetos: [{id, x, y, altura, rotacao, escala, luz?}], luzes: {fixas: {Luz_<n>: {...}}} }
Assim uma proposta pode ser aberta, mexida, compartilhada como versão (?v=) ou virar a disposição do Gustavo.
Além do arranjo, cada proposta leva o texto do designer (ideia, técnicas, paleta, plano de luz, lista de compras).

Coordenadas: x = leste (0 na face interna da parede oeste), y = sul (0 na face interna da fachada), metros.
rotacao: 0 = frente para o sul (entrada); 90 = leste; 180 = norte (varanda); -90 = oeste.
Objetos de piso e de parede têm a origem na face de trás: encostados numa parede, a origem fica na parede.

Cômodos: "frente" = cômodo junto da varanda (quarto), "fundo" = cômodo junto da entrada (sala). As posições
são escritas na planta v11 e levadas para a planta atual pelo o(). O que fica na cozinha e na varanda vem da
disposição atual do Gustavo (arquivo --minha, já na planta atual).

Uso:  python scripts/gerar_propostas.py [--minha arranjo.json]
      (sem --minha, baixa a disposição atual do site no ar, /api/arranjo)
"""
import json, os, sys, urllib.request

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAI = os.path.join(RAIZ, "site", "propostas", "propostas.json")
SITE = "https://home-sweet-home.gustavo-albuquerque-oliveira-44.workers.dev"
# As propostas foram desenhadas na planta v11 (retângulo de 2,85 m). As coordenadas abaixo continuam nesse
# referencial e o o() as leva para a planta atual (scripts/remapear_coords.py), cômodo por cômodo.
from remapear_coords import remap, NOVO
L = 2.85            # largura interna (v11)
F0, F1 = 2.40, 5.90  # cômodo da frente (varanda), v11
B0, B1 = 6.23, 9.13  # cômodo do fundo (entrada), v11

def minha():
    if "--minha" in sys.argv:
        return json.load(open(sys.argv[sys.argv.index("--minha") + 1], encoding="utf-8"))
    with urllib.request.urlopen(f"{SITE}/api/arranjo", timeout=30) as r:
        return json.load(r)["arranjo"]

def o(id_, x, y, altura=0.0, rotacao=0, escala=(1, 1, 1), **luz):
    x, y = remap(x, y)
    d = dict(id=id_, x=round(x, 3), y=round(y, 3), altura=round(altura, 3), rotacao=rotacao, escala=list(escala))
    if luz: d["luz"] = luz
    return d

# luzes fixas do apartamento: Luz_0 ventilador (frente), Luz_1 plafon do fundo, Luz_2 cozinha, Luz_3 banheiro, Luz_4 hall
NOITE_BAIXA = {"Luz_0": {"ligada": False}, "Luz_1": {"ligada": False}, "Luz_2": {"kelvin": 3000, "dimmer": 0.6},
               "Luz_4": {"kelvin": 2700, "dimmer": 0.4}}
MESA = 0.785  # tampo da mesa do computador

def cozinha_e_varanda(base, sem=()):
    """O que o Gustavo já decidiu e as propostas mantêm: cozinha e varanda (plantas, remos, placas, rede)."""
    manter = []
    for d in base["objetos"]:
        if d["id"] in sem: continue
        # (a disposição do Gustavo já está na planta atual)
        if d["y"] > NOVO["cozinha"][1] - 0.03 or (d["y"] < NOVO["varanda"][3] + 0.05 and d["id"] != "rede") or d["id"] in ("placas_samba", "remos"):
            manter.append(d)
    return manter

REFS = [
    {"titulo": "Living Etc: como fazer luz em camadas (designers)", "url": "https://www.livingetc.com/us/advice/layered-lighting"},
    {"titulo": "Homes & Gardens: distâncias e circulação na sala", "url": "https://www.homesandgardens.com/interior-design/living-rooms/a-guide-to-living-room-clearances-measurements-and-spacing"},
    {"titulo": "Living Etc: design biofílico é sobre pessoas, não só plantas", "url": "https://www.livingetc.com/advice/biophilic-design-is-about-people-not-plants"},
    {"titulo": "Apartment Therapy: o que é o estilo Japandi", "url": "https://www.apartmenttherapy.com/what-is-japandi-37497332"},
    {"titulo": "Wallpaper*: apê em São Paulo com madeira e biofilia (André Luque)", "url": "https://wallpaper.com/design-interiors/sao-paulo-apartment-andre-luque"},
    {"titulo": "Dezeen: apê de Melina Romano em tons terrosos", "url": "https://www.dezeen.com/?p=1471972"},
    {"titulo": "Wallpaper*: Terrace Apartment, Guto Requena (natureza para dentro)", "url": "https://wallpaper.com/architecture/the-terrace-apartment-estudio-guto-requena-sao-paulo-brazil"},
]

PALETA = [
    {"nome": "Branco quente (paredes)", "hex": "#F1ECE3", "onde": "paredes e teto (já são brancas)"},
    {"nome": "Linho cru", "hex": "#D8CDBB", "onde": "sofá, cortina, roupa de cama"},
    {"nome": "Freijó", "hex": "#B58A5E", "onde": "madeira clara: mesa, cadeiras, cabeceira, guarda-roupa"},
    {"nome": "Nogueira", "hex": "#6E4529", "onde": "madeira escura: pés, criados, mesa lateral"},
    {"nome": "Juta / palha", "hex": "#CDB48C", "onde": "tapete, palhinha, pendente"},
    {"nome": "Verde-folha", "hex": "#2F5A2C", "onde": "plantas (a cor de destaque é viva)"},
    {"nome": "Terracota", "hex": "#A9573A", "onde": "10% de acento: almofada, rede, vasos"},
]

LINHA = {
    "titulo": "Linha de design: minimalismo quente + biofilia + luz baixa",
    "texto": ("A base é o minimalismo quente (Japandi): poucas peças, todas com função, madeira em dois tons, "
              "tecidos naturais e nada de brilho. A biofilia traz a natureza para dentro: plantas onde há luz, "
              "texturas naturais (linho, juta, palhinha) e vista para as árvores. A luz é baixa e em camadas: "
              "à noite o plafon fica apagado e a casa é acesa por várias fontes quentes (2.400 a 2.700 K) em "
              "alturas diferentes, como num restaurante bom."),
    "regras": [
        "Regra 60-30-10: 60% de branco quente e linho, 30% de madeira, 10% de acento (verde das plantas e terracota).",
        "Luz em 3 camadas: ambiente (indireta, rebatida na parede), tarefa (mesa, leitura, cozinha) e destaque (quadros, plantas). Cada camada com intensidade diferente e tudo com dimmer.",
        "Temperatura de cor igual na casa toda à noite: 2.700 K (a fita da cabeceira 2.400 K). Na mesa de trabalho, 3.000 K.",
        "Luz na altura dos olhos ou abaixo dela: abajures, luminária de chão e fita de LED. O teto fica escuro, e o ambiente parece mais aconchegante e maior.",
        "Circulação livre de 60 a 90 cm entre móveis; 40 a 45 cm entre sofá e mesa; 60 cm ao lado da cama; 75 cm atrás de uma cadeira de jantar.",
        "Quadros com o centro a 1,45 a 1,55 m do chão; sobre sofá ou cabeceira, a base fica 15 a 25 cm acima do móvel.",
        "Tapete ancora a zona: os pés da frente do sofá (ou 2/3 da cama) ficam em cima dele.",
        "Pendente sobre a mesa de jantar a 75 a 90 cm do tampo.",
        "Plantas grandes onde há luz natural (cômodo da varanda); no cômodo sem janela, só plantas de pouca luz (zamioculca, jiboia, espada-de-são-jorge).",
        "Curadoria pessoal: os objetos do Gustavo (gravuras, quadros P&B, remos, placas de samba, rede) entram como protagonistas; o resto é fundo neutro.",
    ],
}

def proposta_sala_na_varanda(base):
    """A: cenário que o Gustavo já está montando (sala, trabalho e jantar na frente; quarto no fundo), refinado."""
    obj = cozinha_e_varanda(base) + [d for d in base["objetos"] if d["id"] == "rede"]
    obj += [
        # ---------- frente: sala, escritório e jantar (luz natural da varanda)
        o("tapete_sala", 1.05, 3.75),
        o("sofa_linho", 0.0, 3.75, rotacao=90),
        o("quadro_abstrato_grande", 0.0, 3.75, 1.30, 90),
        o("quadros_gravuras", 0.44, F1, 1.55, 180),
        o("mesa_lateral", 0.25, 4.80),
        o("luminaria_cogumelo", 0.25, 4.80, 0.52, kelvin=2700, dimmer=0.5),
        o("luminaria_coluna_papel", 0.18, 2.60, kelvin=2700, dimmer=0.7),
        o("planta_macrame", 0.32, 2.62, 2.6, 18),
        o("mesa_computador", L, 5.08, 0, -90),
        o("cadeira_escritorio", 1.95, 5.05, 0, 90),
        o("luminaria_articulada", 2.72, 4.45, MESA, -90, kelvin=3000),
        o("planta_pilea", 2.66, 5.72, MESA),
        o("estante_parede", L, 5.08, 1.88, -90),
        o("mesa_jantar_redonda", 2.35, 3.45),
        o("cadeira_madeira", 1.72, 3.45, 0, 90),
        o("cadeira_madeira", 2.35, 4.02, 0, 180),
        o("pendente_palha", 2.35, 3.45, 2.6, kelvin=2700, dimmer=0.6),
        o("quadro_jardim_botanico", L, 3.45, 1.50, -90),
        # ---------- fundo: quarto (sem janela: escuro e silencioso, bom para dormir)
        o("guarda_roupa", 0.0, 6.99, 0, 90),
        o("cabeceira_ripada", 2.09, B1, 0.80, 180, (0.84, 1, 1), kelvin=2400, dimmer=0.6),
        o("cama_casal", 2.10, B1 - 0.075, 0, 180),
        o("tapete_quarto", 2.05, 7.80),
        o("criado_mudo", 1.105, B1, 0, 180),
        o("luminaria_globo_mesa", 1.105, 8.95, 0.50, kelvin=2700, dimmer=0.5),
        o("quadros_pb", 2.10, B1, 1.65, 180),
        o("planta_zamioculca", 2.58, 6.72),
    ]
    return dict(
        id="sala-na-varanda", nome="A · Sala-jardim na varanda",
        resumo="O seu cenário de hoje, refinado: sala, trabalho e jantar no cômodo da varanda; quarto no fundo, perto da entrada.",
        ideia=("O cômodo da varanda é o único com luz natural, então fica com o que se usa de dia: trabalhar, "
               "receber e comer. A mesa do computador continua na parede leste, com a luz da varanda entrando "
               "pela esquerda (sem reflexo na tela e sem você ficar contra a luz). O sofá vai para a parede oeste, "
               "virado para a varanda e para as árvores, e uma mesa redonda de 75 cm faz o canto do jantar. O "
               "cômodo do fundo, sem janela, vira um quarto escuro e silencioso, com cabeceira de madeira e luz indireta."),
        zonas=[{"comodo": "Cômodo da varanda", "uso": "sala + escritório + jantar para 2"},
               {"comodo": "Cômodo da entrada", "uso": "quarto"}],
        pros=["O trabalho e as plantas ficam com a luz do dia.", "O quarto fica no cômodo mais escuro e longe da rua: melhor para dormir.",
              "Você trabalha e come olhando para a varanda e as árvores."],
        contras=["Todo mundo atravessa o quarto para chegar à sala e ao banheiro. Dica: cama arrumada e uma cortina de linho no vão do hall, se quiser privacidade.",
                 "O cômodo da varanda acumula três funções; a ordem (cada coisa com seu lugar) é o que mantém a calma."],
        tecnicas=[
            {"titulo": "Zoneamento por tapete e por luz", "texto": "O tapete de juta marca a sala; o pendente de palha marca o jantar; a luminária articulada marca o trabalho. Três zonas num cômodo de 10 m², sem parede."},
            {"titulo": "Mesa perpendicular à janela", "texto": "A luz da varanda chega de lado na tela: nada de reflexo nem de rosto escuro nas chamadas."},
            {"titulo": "Peças com pernas", "texto": "Sofá, mesas e criado com pés palito deixam o piso aparecer embaixo: o cômodo parece maior."},
            {"titulo": "Redondo em espaço pequeno", "texto": "Mesa redonda não tem quina no caminho e acomoda um terceiro lugar quando precisa."},
            {"titulo": "Quarto como casulo", "texto": "Cabeceira ripada de freijó com fita de LED escondida (luz rebatida na parede), criado com abajur e o plafon apagado. Cores mais quentes e nada de luz branca."},
            {"titulo": "Plantas certas para cada luz", "texto": "Na frente, onde bate sol: as da varanda, a pilea e o macramê. No fundo, sem janela: zamioculca e jiboia, que aguentam pouca luz."},
        ],
        luz=("À noite: plafons do quarto e da sala apagados. Sala com a luminária de papel (2.700 K, 70%) e o abajur "
             "cogumelo (50%); jantar com o pendente de palha a ~87 cm do tampo (60%); trabalho com a articulada a "
             "3.000 K. No quarto, a fita da cabeceira (2.400 K, 60%) e o abajur. Cozinha com 60% e hall com 40%."),
        compras=[
            {"item": "Sofá 2 lugares de linho com pés de madeira", "medida": "1,50 × 0,82 m, assento a 43 cm"},
            {"item": "Mesa de jantar redonda de madeira, pé central", "medida": "Ø 75 cm, 75 cm de altura"},
            {"item": "2 cadeiras de madeira com assento de palhinha", "medida": "45 × 50 cm"},
            {"item": "Tapete de juta ou sisal", "medida": "1,40 × 2,00 m"},
            {"item": "Mesa lateral redonda", "medida": "Ø 40 cm, 52 cm de altura"},
            {"item": "Pendente de palha", "medida": "Ø 50 cm, fio regulável"},
            {"item": "Luminária de chão de papel e abajur cogumelo", "medida": "lâmpadas de 2.700 K com dimmer"},
            {"item": "Prateleiras de parede de madeira", "medida": "3 × 1,00 × 0,24 m"},
            {"item": "Guarda-roupa de portas de correr", "medida": "1,50 × 0,58 × 2,20 m"},
            {"item": "Cabeceira (painel ripado) com fita de LED", "medida": "1,53 × 1,10 m, LED 2.400 K"},
            {"item": "Criado-mudo e abajur de globo", "medida": "45 × 35 cm"},
            {"item": "Tapete de lã cru", "medida": "1,60 × 2,30 m"},
            {"item": "Zamioculca e jiboia", "medida": "plantas de pouca luz"},
        ],
        arranjo=dict(versao=1, descricao="Proposta A: sala-jardim na varanda", objetos=obj, luzes={"fixas": NOITE_BAIXA}),
    )

def proposta_quarto_na_varanda(base):
    """B: o inverso. Quarto no cômodo da varanda; sala, trabalho e jantar no fundo, junto da cozinha."""
    rede = dict(id="rede", x=2.075, y=1.275, altura=1.86, rotacao=0,
                ganchos=[[2.82, 2.20, 1.82, -1, 0, 0], [1.33, 0.35, 1.90, 1, 0, 0]],
                corda=[0.30, 0.30], tecido=2, largura=1.4, cor="#a34a2a", carga=False)
    for d in base["objetos"]:  # mesma rede (cor, tecido) do Gustavo, só que inteira dentro da varanda
        if d["id"] == "rede": rede.update({k: d[k] for k in ("cor", "tecido", "largura") if k in d})
    obj = cozinha_e_varanda(base) + [rede]
    yc = 3.70  # centro da cama
    obj += [
        # ---------- frente: quarto com vista para as árvores
        o("tapete_quarto", 1.35, yc, 0, 90),
        o("cabeceira_ripada", 0.0, yc, 0.80, 90, kelvin=2400, dimmer=0.6),
        o("cama_casal", 0.075, yc, 0, 90),
        o("quadros_pb", 0.0, yc, 1.65, 90),
        o("criado_mudo", 0.075, yc - 0.98, 0, 90),
        o("criado_mudo", 0.075, yc + 0.98, 0, 90),
        o("luminaria_cogumelo", 0.26, yc - 0.98, 0.50, kelvin=2700, dimmer=0.5),
        o("luminaria_cogumelo", 0.26, yc + 0.98, 0.50, kelvin=2700, dimmer=0.5),
        o("guarda_roupa", L, 5.28, 0, -90, (0.8, 1, 1)),
        o("cortina_linho", 2.13, F0, 1.30, 0, (0.82, 1, 1)),
        o("quadros_gravuras", L, 3.55, 1.55, -90),
        # ---------- fundo: sala, escritório e jantar, junto da cozinha
        o("tapete_sala", 0.95, 7.60),
        o("sofa_linho", 0.0, 7.60, 0, 90),
        o("quadro_abstrato_grande", 0.0, 7.60, 1.35, 90),
        o("luminaria_tripe", 0.30, 6.55, kelvin=2700, dimmer=0.7),
        o("mesa_computador", L, 8.33, 0, -90),
        o("cadeira_escritorio", 1.95, 8.33, 0, 90),
        o("luminaria_articulada", 2.72, 7.70, MESA, -90, kelvin=3000),
        o("estante_parede", L, 8.33, 1.88, -90),
        o("mesa_jantar_redonda", 2.35, 6.78),
        o("cadeira_madeira", 1.72, 6.78, 0, 90),
        o("cadeira_madeira", 2.35, 7.27, 0, 180),
        o("pendente_palha", 2.35, 6.78, 2.6, kelvin=2700, dimmer=0.6),
        o("quadro_jardim_botanico", L, 6.78, 1.50, -90),
        o("planta_zamioculca", 1.93, 8.92),
    ]
    return dict(
        id="quarto-na-varanda", nome="B · Quarto na varanda (o inverso)",
        resumo="O teste que você pediu: quarto no cômodo da varanda, com vista para as árvores; sala, trabalho e jantar no fundo, perto da cozinha.",
        ideia=("Inverte os papéis: o quarto vai para a frente, onde acorda com a luz da manhã (a fachada aponta para "
               "leste-sudeste) e com as árvores na janela, e ganha a varanda e o banheiro como uma suíte. O cômodo "
               "do fundo vira o lado social, colado na cozinha: jantar a dois passos do fogão, sofá na parede oeste "
               "e a mesa do computador na parede leste. Como esse cômodo não tem janela, ele vira um lounge de luz "
               "baixa à noite (abajur de tripé, pendente de palha, quadro grande iluminado)."),
        zonas=[{"comodo": "Cômodo da varanda", "uso": "quarto (suíte com a varanda)"},
               {"comodo": "Cômodo da entrada", "uso": "sala + escritório + jantar para 2"}],
        pros=["Quarto privativo: ninguém atravessa o quarto para chegar à sala.", "Acordar com luz natural e vista para as árvores; a rede fica inteira na varanda, como extensão do quarto.",
              "Jantar colado na cozinha: servir e tirar a mesa fica fácil."],
        contras=["A mesa do computador fica sem luz natural (só a luminária). Se você trabalha muito de dia, é o maior custo desta opção.",
                 "Visita que for ao banheiro passa pelo quarto.", "Luz da manhã no quarto: precisa de cortina que escureça (linho com forro blackout)."],
        tecnicas=[
            {"titulo": "Cama em posição de comando", "texto": "Cabeceira na parede oeste: deitado, você vê a porta da varanda e a passagem, sem ficar de frente para nenhuma delas."},
            {"titulo": "Simetria no quarto", "texto": "Dois criados e dois abajures iguais acalmam o olhar; a cabeceira ripada com LED escondido faz a luz ambiente."},
            {"titulo": "Cortina do teto ao chão", "texto": "Linho na porta da varanda, num trilho rente ao teto: alonga o pé-direito, filtra o sol da manhã e esconde a área de serviço."},
            {"titulo": "Sala-lounge sem janela", "texto": "Em vez de lutar contra a falta de luz natural, assume o clima de fim de tarde: paredes claras, madeira, um quadro grande e só luz quente e baixa."},
            {"titulo": "Jantar junto da cozinha", "texto": "A mesa redonda fica no canto leste, com o pendente de palha a ~87 cm do tampo; o caminho do hall para o quarto passa livre pelo lado oeste."},
            {"titulo": "Plantas certas para cada luz", "texto": "As grandes ficam na varanda; no fundo, jiboia e zamioculca, que aguentam pouca luz."},
        ],
        luz=("À noite: plafons do quarto e da sala apagados. Quarto com a fita da cabeceira (2.400 K, 60%) e os dois "
             "cogumelos (50%). Sala com o tripé (70%), jantar com o pendente de palha (60%), trabalho com a "
             "articulada a 3.000 K. Cozinha com 60% e hall com 40%."),
        compras=[
            {"item": "Cabeceira (painel ripado) com fita de LED", "medida": "1,80 × 1,10 m, LED 2.400 K"},
            {"item": "2 criados-mudos e 2 abajures cogumelo", "medida": "45 × 35 cm"},
            {"item": "Guarda-roupa de portas de correr", "medida": "1,20 × 0,58 × 2,20 m"},
            {"item": "Cortina de linho com forro blackout e trilho de teto", "medida": "1,40 × 2,50 m"},
            {"item": "Tapete de lã cru", "medida": "1,60 × 2,30 m"},
            {"item": "Sofá 2 lugares de linho com pés de madeira", "medida": "1,50 × 0,82 m"},
            {"item": "Tapete de juta", "medida": "1,40 × 2,00 m"},
            {"item": "Mesa de jantar redonda, pé central", "medida": "Ø 75 cm"},
            {"item": "2 cadeiras de madeira com palhinha", "medida": "45 × 50 cm"},
            {"item": "Pendente de palha", "medida": "Ø 50 cm"},
            {"item": "Luminária de chão tripé com cúpula de linho", "medida": "1,55 m, 2.700 K"},
            {"item": "Tela grande neutra", "medida": "1,20 × 0,80 m"},
            {"item": "Prateleiras de parede", "medida": "3 × 1,00 × 0,24 m"},
            {"item": "Zamioculca e jiboia", "medida": "plantas de pouca luz"},
        ],
        arranjo=dict(versao=1, descricao="Proposta B: quarto na varanda", objetos=obj, luzes={"fixas": NOITE_BAIXA}),
    )

if __name__ == "__main__":
    base = minha()
    props = [proposta_sala_na_varanda(base), proposta_quarto_na_varanda(base)]
    os.makedirs(os.path.dirname(SAI), exist_ok=True)
    json.dump(dict(versao=1, gerado_por="scripts/gerar_propostas.py", linha=LINHA, paleta=PALETA, referencias=REFS, propostas=props),
              open(SAI, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    for p in props: print(p["id"], len(p["arranjo"]["objetos"]), "objetos")
    print("ok:", SAI)
