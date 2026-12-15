package com.fila.apiatendimento.controller;

import com.fila.apiatendimento.entity.Painel;
import com.fila.apiatendimento.repository.PainelRepository;
import com.fila.apiatendimento.service.PainelCredencialService;
import com.fila.apiatendimento.service.PainelCredencialService.CredencialEmitida;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;

/**
 * Credencial de dispositivo do painel. Protegido pelo matcher /api/admin/** (papel admin).
 * O token só é devolvido em {@code POST} (gerar), uma única vez.
 */
@RestController
@RequestMapping("/api/admin/painel/{id}/credencial")
public class PainelCredencialController {

    private final PainelCredencialService service;
    private final PainelRepository painelRepository;

    public PainelCredencialController(PainelCredencialService service, PainelRepository painelRepository) {
        this.service = service;
        this.painelRepository = painelRepository;
    }

    public record EstadoCredencial(String status, LocalDateTime expiraEm,
                                   LocalDateTime criadaEm, String criadaPor) {}

    /** Gera (ou regenera, invalidando a anterior) a credencial do painel. */
    @PostMapping
    public CredencialEmitida gerar(@PathVariable Integer id, @AuthenticationPrincipal Jwt jwt) {
        String usuario = jwt.getClaimAsString("preferred_username");
        return service.gerar(id, usuario != null ? usuario : jwt.getSubject());
    }

    @GetMapping
    public ResponseEntity<EstadoCredencial> estado(@PathVariable Integer id) {
        return painelRepository.findById(id)
                .map(p -> ResponseEntity.ok(new EstadoCredencial(
                        p.getCredencialStatus() != null ? p.getCredencialStatus() : "NENHUMA",
                        p.getCredencialExpiraEm(), p.getCredencialCriadaEm(), p.getCredencialCriadaPor())))
                .orElse(ResponseEntity.notFound().build());
    }

    @DeleteMapping
    public ResponseEntity<Void> revogar(@PathVariable Integer id) {
        service.revogar(id);
        return ResponseEntity.noContent().build();
    }
}
