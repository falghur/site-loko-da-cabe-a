# Origem local do painel compartilhado

O painel React usa `http://admin.localhost:5173` com proxy de desenvolvimento no Vite. O proxy aceita os caminhos e métodos necessários, verifica o host e encaminha a origem do navegador ao NestJS. Uma chave própria identifica a ponte. O NestJS valida a chave, a origem nas mutações e o CSRF, usando as mesmas sessões persistidas e regras de vínculo do core.

Os cookies têm nomes próprios e ficam restritos a `admin.localhost`. A ponte Astro e a autenticação legada continuam com seus contratos. O PostgreSQL permanece na rede Docker. A configuração de origem, HTTPS e proxy de produção será tratada na etapa de infraestrutura aprovada. [Guia de autenticação](../architecture/AUTHENTICATION.md)
