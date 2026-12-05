// 0012 — Remove "projetos estratégicos" que na verdade são processos
// O arquivo 04_processos foi enviado no quadro de Projetos da tela de Importação; como os dois
// arquivos têm as colunas "codigo" e "nome", cada processo (ADM01, AL01...) virou um projeto.
// Apaga só o projeto cujo código é igual ao de um processo E que não tem nenhuma meta ligada
// (nem como projeto principal, nem como secundário). Os projetos de verdade (P1..P5) não são tocados.
migrate(
  (app) => {
    const projetos = app.findAllRecords('projetos_estrategicos')
    let removidos = 0
    projetos.forEach((proj) => {
      const codigo = proj.getString('codigo').trim()
      if (!codigo) return

      let ehProcesso = false
      try {
        app.findFirstRecordByData('processos', 'codigo', codigo)
        ehProcesso = true
      } catch (_) {}
      if (!ehProcesso) return

      const metas = app.findRecordsByFilter(
        'metas',
        'projeto = {:id} || projeto_secundario = {:id}',
        '',
        1,
        0,
        { id: proj.id },
      )
      if (metas.length > 0) return

      app.delete(proj)
      removidos++
    })
    console.log('[0012] projetos removidos (eram processos): ' + removidos)
  },
  (app) => {
    // Sem reversão: os registros removidos eram cópias indevidas dos processos
  },
)
