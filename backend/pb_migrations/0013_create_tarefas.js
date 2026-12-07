// 0013 — Tarefas (aba "Tarefas" da Navegação Principal, visões Lista e Kanban)
// Quadro da equipe: todo usuário logado vê e move as tarefas; quem criou fica registrado
// em "criado_por" (não pode ser trocado depois); só quem criou ou um admin apaga.
migrate(
  (app) => {
    if (app.hasTable('tarefas')) return
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    const tarefas = new Collection({
      name: 'tarefas',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != '' && @request.body.criado_por = @request.auth.id",
      updateRule: "@request.auth.id != '' && @request.body.criado_por:isset = false",
      deleteRule: "@request.auth.id != '' && (criado_por = @request.auth.id || @request.auth.role = 'admin')",
      fields: [
        { name: 'nome', type: 'text', required: true, max: 200 },
        { name: 'descricao', type: 'text', max: 10000 },
        { name: 'urgencia', type: 'select', required: true, maxSelect: 1, values: ['baixa', 'media', 'alta'] },
        { name: 'prazo', type: 'date' },
        {
          name: 'status',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['a_fazer', 'em_andamento', 'concluida'],
        },
        {
          name: 'criado_por',
          type: 'relation',
          collectionId: usersCol.id,
          maxSelect: 1,
          cascadeDelete: false,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_tarefas_status ON tarefas (status)',
        'CREATE INDEX idx_tarefas_prazo ON tarefas (prazo)',
      ],
    })
    app.save(tarefas)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('tarefas'))
    } catch (_) {}
  },
)
