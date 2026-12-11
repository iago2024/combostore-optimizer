# ComboStore Optimizer 2.0.1

O otimizador mantém os controles existentes e adiciona uma aba de análise por hardware com GPT Sol 6.1 via Xingchi.

## Análise com IA

1. Abra **GPT Sol · Análise do PC**.
2. Neste PC, se o Studio já tiver o cadastro privado, o otimizador pode usar o Pro local após validar HWID, DPAPI do Windows e IP. A chave privada não acompanha o EXE. Confira a conexão. O build pode incluir a conexão Free, sujeita à cota do provedor. Uma chave Xingchi pessoal pode ser salva no campo; ela fica criptografada no perfil deste Windows.
3. Descreva o objetivo e clique em **Analisar meu PC**.
4. Revise o diagnóstico, as limitações e cada justificativa. A coleta envia CPU, GPU, memória, versão do Windows, discos, bateria e plano de energia ao provedor. Não envia hostname, números de série ou arquivos pessoais.
5. Selecione as ações que deseja e use **Aplicar selecionados**. A análise não aplica ajustes automaticamente. As ações do plano são limitadas ao catálogo local e possuem comandos de reversão predefinidos.

O aplicativo não executa scripts gerados pelo modelo. IDs desconhecidos, repetidos ou fora do plano são rejeitados no processo principal. Uma recomendação de CPU AMD é rejeitada quando a CPU coletada não corresponde. As execuções são registradas em `%APPDATA%\ComboStore Optimizer\ai-journal.jsonl`.

**Reverter selecionados** usa os valores predefinidos no catálogo existente; não garante recuperar exatamente o estado anterior. O botão do topo cria um ponto de restauração pelo Windows. Algumas ações exigem executar o otimizador como administrador e podem depender de reinício ou do hardware/driver. Os presets existentes mantêm o comportamento anterior.

## Estado da verificação

- 17 abas e 122 instâncias de botões do conteúdo: handlers presentes e invocados em uma interface de teste com APIs simuladas, sem erro JavaScript.
- 93 scripts de aplicação/reversão: sintaxe validada pelo parser do Windows PowerShell, sem executar os ajustes.
- Testes automatizados da IA: validação do plano, rejeição de comandos/IDs estranhos, hardware incompatível, ausência de execução durante análise, reversão cadastrada e cancelamento.
- Uma análise real pelo GPT Pro privado foi concluída após conferir a identidade do PC e o IP autorizado. Nenhum ajuste foi executado. Após o reset de cota, uma análise real com a conexão Free da comunidade também foi concluída.

Esses testes não comprovam o efeito de todos os ajustes no Windows nem ganhos de desempenho. Não foram aplicados presets, removidos aplicativos ou alterados serviços durante a auditoria.

## Compilar

Use Python apenas para as ferramentas de auditoria, Node.js para `npm test`, Electron 44.9.1 x64 como runtime e o compilador C# do .NET Framework do Windows para o launcher:

```powershell
npm test
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/build.ps1 -RuntimeRoot "C:\caminho\do\runtime" -OutputDirectory dist
```

Para incluir uma conexão Free autorizada, defina `COMBO_FREE_API_KEY` apenas no ambiente de build. Não coloque chaves em arquivos publicados. O build gera o EXE versionado e `Optimizer-SHA256SUMS.txt`.
