package com.fila.apiatendimento.dto;

import java.time.LocalDateTime;

/**
 * {@code categoriaPrioridade} (NENHUMA/POR_LEI/ESPECIAL/EMERGENCIA) só é preenchida nas listagens
 * (triagem "Aguardando atendimento" e atendimento "Fila Aguardando"); nas demais respostas é null.
 */
public record AtendimentoResponse(Integer id, String senha, Long cpf, String nomePessoa, String servicoId,
                                  String status, String estacao, String aviso, LocalDateTime horarioChegada,
                                  String categoriaPrioridade) {

    // Construtor de conveniência (sem aviso, horarioChegada nem categoria) — mantém as chamadas existentes.
    public AtendimentoResponse(Integer id, String senha, Long cpf, String nomePessoa, String servicoId, String status, String estacao) {
        this(id, senha, cpf, nomePessoa, servicoId, status, estacao, null, null, null);
    }

    // Construtor de conveniência (com aviso, sem horarioChegada nem categoria) — mantém as chamadas existentes.
    public AtendimentoResponse(Integer id, String senha, Long cpf, String nomePessoa, String servicoId, String status, String estacao, String aviso) {
        this(id, senha, cpf, nomePessoa, servicoId, status, estacao, aviso, null, null);
    }

    // Construtor de conveniência (com aviso e horarioChegada, sem categoria).
    public AtendimentoResponse(Integer id, String senha, Long cpf, String nomePessoa, String servicoId, String status, String estacao, String aviso, LocalDateTime horarioChegada) {
        this(id, senha, cpf, nomePessoa, servicoId, status, estacao, aviso, horarioChegada, null);
    }
}
