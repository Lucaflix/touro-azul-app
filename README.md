# Touro Azul — Fotos e Vídeos

App web que funciona em **computador, Android e iPhone**. Tira fotos e grava vídeos com um **carimbo** contendo:

- Logo da empresa (a mesma da camisa: Touro Azul Solutions)
- Telefone: **62 99434-3085**
- Data (dd/mm/aaaa), hora (hh:mm:ss), dia da semana e ano por extenso

O carimbo aparece **ao vivo na tela** e fica **gravado na foto e no vídeo** final.

## Recursos

- 📷 Foto e 🎥 vídeo pela câmera ao vivo ou pela câmera nativa do celular
- ✏️ **Editor de foto embutido**: brilho, contraste, saturação, cortes (1:1, 4:5, 9:16, 16:9), girar 90°, espelhar e desfazer
- 🎤 **Assistente de edição por voz/IA (especializado em piscinas)**: entende comandos como “deixa a água mais azul”, “tira o verde”, “faz para o story”, “preto e branco”, “gira 180°”, “mais quente”, “sépia”, “espelhar” e muito mais. A edição básica funciona localmente; o chat pode usar um serviço externo, sujeito a disponibilidade e limites.
- ✨ **Gerar foto por IA**: escreva ou fale a cena (“piscina azul limpa ao entardecer”). O serviço externo pode aplicar limites temporários. O comando de vídeo cria um clipe curto com movimento digital a partir de uma imagem; não é síntese generativa de vídeo.
- 📤 **Compartilhar em todas as redes**: botão que abre a lista de apps do celular (WhatsApp, Telegram, Instagram, Facebook, X, TikTok, e-mail) com o arquivo anexo, além de atalhos para cada rede e copiar imagem
- 💧 **Aba Dosagem**: calcula volume para piscina retangular com profundidade estimada de 1,30 m. A foto faz apenas triagem visual; as doses são calculadas pela dose do rótulo informada pelo usuário (g/10.000 L), arredondada para cima em blocos de 50 g. Sem rótulo, não inventa dose. Suspeita visual de metais é sinalizada, mas não tratada como diagnóstico. A imagem não mede cloro, pH, alcalinidade ou metais.
- 💾 Salvar arquivo (PNG para fotos, WebM/MP4 para vídeos)
- 📲 Instalável como app na tela de início (PWA)

## Abrir no computador

Dê duplo clique no atalho **Touro Azul** na Área de Trabalho (ou em `Abrir Touro Azul.bat`).
Ele inicia o servidor e abre `http://localhost:3000`.

Outra opção, na pasta do app:

```powershell
node server.js
```

## Abrir no celular (Android e iPhone)

O `localhost` do celular é o próprio celular, então use o IP da máquina na mesma rede Wi-Fi:

- **HTTP (simples):** `http://192.168.1.106:3000` — os botões **Foto (câmera nativa)** e **Vídeo (câmera nativa)** funcionam normalmente; a câmera ao vivo não, porque exige HTTPS.
- **HTTPS (câmera ao vivo e compartilhamento com arquivo):** dê duplo clique em **`Abrir no celular (HTTPS).bat`** e abra `https://192.168.1.106:3443` no celular. Aceite o aviso de certificado (é autoassinado, gerado nesta máquina). Se o IP mudar, edite os dois arquivos `.bat` e `server-https.js` com o novo IP.

Para uma experiência sem aviso de certificado, publique a pasta em qualquer hospedagem HTTPS (GitHub Pages, Netlify, Vercel etc.) — o app é 100% estático.

## Assistente de IA (opcional)

O microfone e o campo de texto já funcionam com interpretação local, sem chave nem internet extra. Para usar ChatGPT na interpretação dos pedidos:

1. Copie `ai-config.example.json` para `ai-config.json`.
2. Coloque sua chave da OpenAI no campo `apiKey`.
3. Reinicie o servidor (`node server.js` ou `node server-https.js`).

Se não houver chave, o app usa automaticamente o interpretador local. **Não coloque a chave em um site público sem proteger o endpoint `/api/ai`.**

O arquivo `ai-memory.json` guarda o contexto do negócio (Touro Azul Solutions, Piscineiro, telefone, estilo de água e exemplos). Ao iniciar, `ai-training.js` carrega esse contexto em segundo plano e, quando a API configurada responde, novos pedidos podem ser salvos como exemplos — isso é memória de prompt, não treinamento dos pesos do modelo. O chat oferece orientação local imediatamente; respostas externas podem demorar ou ter limites de uso.

## Dosagem e segurança

A foto serve somente como triagem visual: pode indicar água verde/azul, mas não confirma metais nem mede cloro livre, pH ou alcalinidade. O app calcula o volume e só calcula gramas quando a dose por 10.000 L é copiada do rótulo do produto. O arredondamento em blocos de 50 g é uma preferência operacional; confira se é compatível com o rótulo e o tamanho da piscina. Nunca misture produtos e use um kit de teste. A IA não prescreve uma dose com base somente na foto.

## Link público para compartilhar

Para enviar um link que funciona em qualquer lugar, publique esta pasta em uma hospedagem HTTPS (GitHub Pages, Netlify, Vercel etc.) ou use um túnel público enquanto o computador estiver ligado:

```powershell
cloudflared tunnel --url http://localhost:3000
```

O comando mostra um endereço `https://....trycloudflare.com` que pode ser enviado para outras pessoas. Ele funciona enquanto o computador e o servidor estiverem ativos.

## Compatibilidade

| Recurso | Android (Chrome) | iPhone (Safari) | Computador |
| --- | --- | --- | --- |
| Câmera ao vivo | Sim, com HTTPS | Sim, com HTTPS | Sim (webcam) |
| Câmera nativa (botões de arquivo) | Sim | Sim | — |
| Gravação com carimbo | Sim (WebM) | Sim (MP4, iOS 14+) | Sim |
| Edição de foto | Sim | Sim | Sim |
| Compartilhar arquivo | Sim (Chrome 128+) | Sim (iOS 12.2+) | Limitado |
| Instalar como app | Sim | Adicionar à Tela de Início | Sim |

O navegador precisa permitir câmera/GPS e pode solicitar permissões.

## Arquivos

| Arquivo | Função |
| --- | --- |
| `index.html` | Interface, câmera, carimbo, edição e compartilhamento |
| `logo.webp` | Logo da empresa (com transparência) |
| `server.js` | Servidor HTTP local |
| `server-https.js` + `cert.pfx` | Servidor HTTPS local para o celular |
| `manifest.json` / `sw.js` | Instalação como PWA e funcionamento offline |
| `icon-*.png` | Ícones do app |
| `Abrir Touro Azul.bat` | Atalho para abrir no computador |
| `Abrir no celular (HTTPS).bat` | Atalho para abrir no celular |

## Observações

- No Android, `capture="environment"` abre a câmera diretamente (sem opção de galeria); para escolher uma foto salva, use **Escolher da galeria**.
- No iPhone, para gravar vídeo com câmera nativa, o Safari abre a câmera e o app aplica o carimbo em seguida.
- O carimbo (logo, telefone, data, hora, dia e ano) está sempre ativo e aparece ao vivo e no arquivo final.
