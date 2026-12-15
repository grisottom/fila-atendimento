package com.fila.apiatendimento.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "painel")
public class Painel {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "agencia_id")
    private String agenciaId;

    @Column(name = "numero_painel")
    private Integer numeroPainel;
    private String localizacao;

    @Column(name = "ultimo_heartbeat")
    private LocalDateTime ultimoHeartbeat;

    public static final String CREDENCIAL_ATIVA = "ATIVA";
    public static final String CREDENCIAL_REVOGADA = "REVOGADA";

    @Column(name = "credencial_jti")
    private String credencialJti;

    @Column(name = "credencial_status")
    private String credencialStatus;

    @Column(name = "credencial_expira_em")
    private LocalDateTime credencialExpiraEm;

    @Column(name = "credencial_criada_em")
    private LocalDateTime credencialCriadaEm;

    @Column(name = "credencial_criada_por")
    private String credencialCriadaPor;

    public Integer getId() { return id; }
    public void setId(Integer id) { this.id = id; }
    public String getAgenciaId() { return agenciaId; }
    public void setAgenciaId(String agenciaId) { this.agenciaId = agenciaId; }
    public Integer getNumeroPainel() { return numeroPainel; }
    public void setNumeroPainel(Integer numeroPainel) { this.numeroPainel = numeroPainel; }
    public String getLocalizacao() { return localizacao; }
    public void setLocalizacao(String localizacao) { this.localizacao = localizacao; }
    public LocalDateTime getUltimoHeartbeat() { return ultimoHeartbeat; }
    public void setUltimoHeartbeat(LocalDateTime ultimoHeartbeat) { this.ultimoHeartbeat = ultimoHeartbeat; }
    public String getCredencialJti() { return credencialJti; }
    public void setCredencialJti(String credencialJti) { this.credencialJti = credencialJti; }
    public String getCredencialStatus() { return credencialStatus; }
    public void setCredencialStatus(String credencialStatus) { this.credencialStatus = credencialStatus; }
    public LocalDateTime getCredencialExpiraEm() { return credencialExpiraEm; }
    public void setCredencialExpiraEm(LocalDateTime credencialExpiraEm) { this.credencialExpiraEm = credencialExpiraEm; }
    public LocalDateTime getCredencialCriadaEm() { return credencialCriadaEm; }
    public void setCredencialCriadaEm(LocalDateTime credencialCriadaEm) { this.credencialCriadaEm = credencialCriadaEm; }
    public String getCredencialCriadaPor() { return credencialCriadaPor; }
    public void setCredencialCriadaPor(String credencialCriadaPor) { this.credencialCriadaPor = credencialCriadaPor; }
}
