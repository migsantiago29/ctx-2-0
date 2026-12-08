// Sincronização das metas com o arquivo 05_metas importado ("o arquivo é a verdade").
// A tela de Importação atualiza/cria as metas do arquivo pelo código; esta rota remove as que
// NÃO estão no arquivo, junto com as avaliações e pulsos delas (comentários e indicadores vão
// em cascata). Metas que continuam no arquivo mantêm todo o histórico.
// Corpo: { manter: ["MT01", ...], executar: false } → prévia (só lista o que sairia)
//        { manter: [...], executar: true }          → remove, tudo numa transação
routerAdd('POST', '/backend/v1/ctx/metas/sincronizar', (e) => {
  const authRecord = e.auth
  const isSuper = e.hasSuperuserAuth ? e.hasSuperuserAuth() : false
  const role = authRecord ? authRecord.getString('role') : ''
  if (!isSuper && role !== 'admin') {
    throw new ForbiddenError('Apenas administradores podem sincronizar as metas.')
  }

  const body = e.requestInfo().body || {}
  const manter = {}
  let qtdManter = 0
  ;(body.manter || []).forEach((c) => {
    const codigo = String(c || '').trim().toUpperCase()
    if (codigo && !manter[codigo]) {
      manter[codigo] = true
      qtdManter++
    }
  })
  // Segurança: arquivo sem nenhuma meta nunca apaga nada
  if (qtdManter === 0) {
    throw new BadRequestError('O arquivo de metas não tem nenhum código: nada foi removido.')
  }

  const contar = (app, colecao, metaId) =>
    app.findRecordsByFilter(colecao, 'meta = {:id}', '', 100000, 0, { id: metaId }).length

  const remover = []
  e.app.findAllRecords('metas').forEach((m) => {
    const codigo = m.getString('codigo').trim().toUpperCase()
    if (manter[codigo]) return
    remover.push({
      id: m.id,
      codigo: m.getString('codigo'),
      titulo: m.getString('titulo'),
      avaliacoes: contar(e.app, 'avaliacoes', m.id),
      pulsos: contar(e.app, 'pulsos', m.id),
    })
  })

  if (!body.executar) {
    return e.json(200, { remover: remover })
  }

  e.app.runInTransaction((txApp) => {
    remover.forEach((item) => {
      ;['avaliacoes', 'pulsos'].forEach((colecao) => {
        txApp
          .findRecordsByFilter(colecao, 'meta = {:id}', '', 100000, 0, { id: item.id })
          .forEach((r) => txApp.delete(r))
      })
      txApp.delete(txApp.findRecordById('metas', item.id))
    })
  })

  return e.json(200, { removidas: remover.length, remover: remover })
})
