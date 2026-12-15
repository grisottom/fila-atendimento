package com.fila.apiatendimento.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fila.apiatendimento.config.NegocioException;
import com.fila.apiatendimento.entity.Painel;
import com.fila.apiatendimento.repository.PainelRepository;
import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jms.core.JmsTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyFactory;
import java.security.interfaces.RSAPrivateKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Credencial de dispositivo do painel: JWT RS256 emitido por esta API e validado pela
 * api-painel (só com a chave pública).
 *
 * <p>Contrato com a api-painel: a credencial VÁLIDA de um painel é a de {@code jti} igual ao
 * registrado em {@code painel.credencial_jti} com status ATIVA. Gerar de novo ou revogar
 * invalida a anterior. A api-painel mantém um mapa {@code agencia:painel -> jti} alimentado
 * pelo tópico {@link #TOPICO_CREDENCIAL} (mudanças) e pela fila
 * {@link #FILA_CREDENCIAIS_REQUEST} (carga na subida). Não existe denylist: um token antigo
 * simplesmente não coincide com o jti vigente, mesmo após reinício da api-painel.
 *
 * <p>O banco guarda só metadados; nem o token nem a chave privada são persistidos.
 */
@Service
public class PainelCredencialService {

    private static final Logger log = LoggerFactory.getLogger(PainelCredencialService.class);

    public static final String TOPICO_CREDENCIAL = "painel-credencial";
    public static final String FILA_CREDENCIAIS_REQUEST = "painel-credenciais-request";

    private final PainelRepository painelRepository;
    private final JmsTemplate jmsTemplate;
    private final ObjectMapper objectMapper;

    private final String privateKeyFile;
    private final String kid;
    private final String issuer;
    private final long validadeDias;

    private RSAPrivateKey privateKey;

    public PainelCredencialService(PainelRepository painelRepository,
                                   JmsTemplate jmsTemplate,
                                   ObjectMapper objectMapper,
                                   @Value("${painel.credencial.private-key-file:}") String privateKeyFile,
                                   @Value("${painel.credencial.kid:painel-1}") String kid,
                                   @Value("${painel.credencial.issuer:fila-painel-emissor}") String issuer,
                                   @Value("${painel.credencial.validade-dias:365}") long validadeDias) {
        this.painelRepository = painelRepository;
        this.jmsTemplate = jmsTemplate;
        this.objectMapper = objectMapper;
        this.privateKeyFile = privateKeyFile;
        this.kid = kid;
        this.issuer = issuer;
        this.validadeDias = validadeDias;
    }

    @PostConstruct
    void carregarChave() {
        if (privateKeyFile == null || privateKeyFile.isBlank()) {
            log.warn("painel.credencial.private-key-file não configurado: emissão de credencial de painel desabilitada");
            return;
        }
        try {
            String pem = Files.readString(Path.of(privateKeyFile));
            String base64 = pem.replaceAll("-----[A-Z ]+-----", "").replaceAll("\\s", "");
            privateKey = (RSAPrivateKey) KeyFactory.getInstance("RSA")
                    .generatePrivate(new PKCS8EncodedKeySpec(Base64.getDecoder().decode(base64)));
            log.info("Chave de emissão de credencial de painel carregada (kid={})", kid);
        } catch (Exception e) {
            // Falha na subida é preferível a emitir com chave errada; mensagem sem o conteúdo da chave.
            throw new IllegalStateException("Não foi possível carregar a chave privada de " + privateKeyFile
                    + " (esperado PEM PKCS#8, RSA): " + e.getMessage(), e);
        }
    }

    /** Resultado da emissão. O token só existe aqui: não é persistido. */
    public record CredencialEmitida(String token, String jti, LocalDateTime expiraEm,
                                    String agenciaId, Integer numeroPainel) {}

    /**
     * Gera uma credencial nova para o painel. Se já havia uma, ela deixa de valer (o jti vigente
     * é sobrescrito e a api-painel é avisada).
     */
    @Transactional
    public CredencialEmitida gerar(Integer painelId, String criadoPor) {
        if (privateKey == null) {
            throw new NegocioException("Emissão de credencial indisponível: chave privada não configurada");
        }
        Painel painel = buscar(painelId);

        Instant agora = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        Instant exp = agora.plus(validadeDias, ChronoUnit.DAYS);
        String jti = UUID.randomUUID().toString();

        String token = assinar(painel, jti, agora, exp);

        painel.setCredencialJti(jti);
        painel.setCredencialStatus(Painel.CREDENCIAL_ATIVA);
        painel.setCredencialExpiraEm(LocalDateTime.ofInstant(exp, ZoneId.systemDefault()));
        painel.setCredencialCriadaEm(LocalDateTime.ofInstant(agora, ZoneId.systemDefault()));
        painel.setCredencialCriadaPor(criadoPor);
        painelRepository.save(painel);

        publicar(painel.getAgenciaId(), painel.getNumeroPainel(), jti, exp);
        log.info("Credencial de painel gerada: agencia={} painel={} jti={} por={}",
                painel.getAgenciaId(), painel.getNumeroPainel(), jti, criadoPor);
        return new CredencialEmitida(token, jti, painel.getCredencialExpiraEm(),
                painel.getAgenciaId(), painel.getNumeroPainel());
    }

    /** Revoga a credencial vigente do painel (idempotente). */
    @Transactional
    public void revogar(Integer painelId) {
        Painel painel = buscar(painelId);
        if (!Painel.CREDENCIAL_ATIVA.equals(painel.getCredencialStatus())) {
            return;
        }
        painel.setCredencialStatus(Painel.CREDENCIAL_REVOGADA);
        painelRepository.save(painel);
        publicar(painel.getAgenciaId(), painel.getNumeroPainel(), null, null);
        log.info("Credencial de painel revogada: agencia={} painel={} jti={}",
                painel.getAgenciaId(), painel.getNumeroPainel(), painel.getCredencialJti());
    }

    /**
     * Avisa a api-painel que o painel não tem mais credencial válida. Usado ao excluir o painel,
     * já que a linha (e o jti) deixa de existir mas o JWT ainda não venceu.
     */
    public void revogarAoExcluir(Painel painel) {
        if (Painel.CREDENCIAL_ATIVA.equals(painel.getCredencialStatus())) {
            publicar(painel.getAgenciaId(), painel.getNumeroPainel(), null, null);
        }
    }

    /** Estado atual: republica a credencial vigente de todos os painéis (resposta ao pedido de carga). */
    @Transactional(readOnly = true)
    public void publicarVigentes() {
        List<Painel> ativos = painelRepository.findByCredencialStatusAndCredencialExpiraEmAfter(
                Painel.CREDENCIAL_ATIVA, LocalDateTime.now());
        for (Painel p : ativos) {
            publicar(p.getAgenciaId(), p.getNumeroPainel(), p.getCredencialJti(),
                    p.getCredencialExpiraEm().atZone(ZoneId.systemDefault()).toInstant());
        }
        log.info("Credenciais vigentes de painel republicadas: {}", ativos.size());
    }

    private Painel buscar(Integer painelId) {
        return painelRepository.findById(painelId)
                .orElseThrow(() -> new IllegalArgumentException("Painel não encontrado: " + painelId));
    }

    private String assinar(Painel painel, String jti, Instant iat, Instant exp) {
        try {
            JWTClaimsSet claims = new JWTClaimsSet.Builder()
                    .issuer(issuer)
                    .subject("painel:" + painel.getAgenciaId() + ":" + painel.getNumeroPainel())
                    .jwtID(jti)
                    .issueTime(Date.from(iat))
                    .expirationTime(Date.from(exp))
                    .claim("agencia", painel.getAgenciaId())
                    .claim("painel", painel.getNumeroPainel())
                    .claim("scope", "painel:read")
                    .build();
            SignedJWT jwt = new SignedJWT(
                    new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(kid).build(), claims);
            jwt.sign(new RSASSASigner(privateKey));
            return jwt.serialize();
        } catch (JOSEException e) {
            throw new IllegalStateException("Falha ao assinar a credencial do painel", e);
        }
    }

    /** jti nulo = painel sem credencial válida (revogada/excluída). */
    private void publicar(String agenciaId, Integer numeroPainel, String jti, Instant exp) {
        Map<String, Object> evento = new LinkedHashMap<>();
        evento.put("agenciaId", agenciaId);
        evento.put("painelId", numeroPainel);
        evento.put("jti", jti);
        evento.put("exp", exp != null ? exp.getEpochSecond() : null);
        try {
            String json = objectMapper.writeValueAsString(evento);
            jmsTemplate.convertAndSend(TOPICO_CREDENCIAL, json);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
