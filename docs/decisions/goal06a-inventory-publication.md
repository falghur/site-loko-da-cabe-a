# Publicação e histórico de estoque Automotive

Veículos e catálogos usam chaves compostas com organização no banco Automotive. O core autoriza o acesso ao estoque e valida a organização dos endpoints públicos. Cada transação de veículo grava a revisão e o evento de auditoria no banco Automotive.

A publicação depende de um atestado de capa vinculado ao veículo e à organização. O runtime do estoque pode consultar atestados. O escritor de mídia será introduzido no GOAL 07A. Até lá, as referências de teste são criadas somente pelo migrator no cluster descartável. [Requisitos e contratos](../requirements/AUTOMOTIVE_INVENTORY.md)
