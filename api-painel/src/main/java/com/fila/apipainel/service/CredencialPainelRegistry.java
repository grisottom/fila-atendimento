package com.fila.apipainel.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import jakarta.jms.ConnectionFactory;
import jakarta.jms.MessageListener;
import jakarta.jms.TextMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jms.core.JmsTemplate;
import org.springframework.jms.listener.DefaultMessageListenerContainer;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;

/**
 * Credencial VIGENTE de cada painel ({@code agencia:painel -> jti}), alimentada pela
 * api-atendimento. Um token só é aceito se o seu {@code jti} for o vigente do painel;
 * painel desconhecido ou sem credencial é rejeitado (fail-closed).
 *
 * <p>Alimentação: tópico {@code painel-credencial} (mudanças em tempo real) e, na subida, o
 * pedido de carga na fila {@code painel-credenciais-request} (a api-atendimento responde
 * republicando as vigentes no mesmo tópico). Enquanto nenhum evento chegou, o pedido é
 * repetido a cada minuto (cobre broker/api-atendimento fora do ar na subida).
 *
 * <p>Não há denylist: um token já substituído não coincide com o jti vigente, mesmo após
 * reinício desta API.
 */
@Service
public class CredencialPainelRegistry {

    private static final Logger log = LoggerFactory.getLogger(CredencialPainelRegistry.class);

    static final String TOPICO_CREDENCIAL = "painel-credencial";
    static final String FILA_CREDENCIAIS_REQUEST = "painel-credenciais-request";

    private final ConnectionFactory connectionFactory;
    private final ObjectMapper objectMapper;

    private final Map<String, String> vigentes = new ConcurrentHashMap<>();
    private final List<Consumer<String>> aoInvalidar = new CopyOnWriteArrayList<>();
    private volatile boolean recebeuEvento = false;

    public CredencialPainelRegistry(ConnectionFactory connectionFactory, ObjectMapper objectMapper) {
        this.connectionFactory = connectionFactory;
        this.objectMapper = objectMapper;
    }

    public static String chave(String agenciaId, int painelId) {
        return agenciaId + ":" + painelId;
    }

    /** O jti é a credencial vigente deste painel? */
    public boolean vigente(String agenciaId, int painelId, String jti) {
        return jti != null && jti.equals(vigentes.get(chave(agenciaId, painelId)));
    }

    /** Registra quem deve ser avisado (chave agencia:painel) quando uma credencial deixa de valer. */
    public void aoInvalidar(Consumer<String> listener) {
        aoInvalidar.add(listener);
    }

    @PostConstruct
    void iniciar() {
        DefaultMessageListenerContainer container = new DefaultMessageListenerContainer();
        container.setConnectionFactory(connectionFactory);
        container.setDestinationName(TOPICO_CREDENCIAL);
        container.setPubSubDomain(true);
        container.setSubscriptionDurable(false);
        container.setMessageListener((MessageListener) message -> {
            try {
                aplicar(((TextMessage) message).getText());
            } catch (Exception e) {
                log.error("Evento {} inválido: {}", TOPICO_CREDENCIAL, e.getMessage());
            }
        });
        container.afterPropertiesSet();
        container.start();
        // Assinatura primeiro, pedido depois: a resposta não se perde.
        solicitarCarga();
    }

    /** Repete o pedido de carga até chegar algum evento. */
    @Scheduled(fixedDelay = 60_000, initialDelay = 60_000)
    void repetirCargaSeNecessario() {
        if (!recebeuEvento) {
            solicitarCarga();
        }
    }

    void aplicar(String body) throws Exception {
        JsonNode json = objectMapper.readTree(body);
        String chave = chave(json.get("agenciaId").asText(), json.get("painelId").asInt());
        JsonNode jtiNode = json.get("jti");
        recebeuEvento = true;

        if (jtiNode == null || jtiNode.isNull()) {
            if (vigentes.remove(chave) != null) {
                log.info("Credencial do painel {} revogada", chave);
                notificar(chave);
            }
            return;
        }
        String anterior = vigentes.put(chave, jtiNode.asText());
        if (anterior != null && !anterior.equals(jtiNode.asText())) {
            log.info("Credencial do painel {} substituída", chave);
            notificar(chave);
        }
    }

    private void notificar(String chave) {
        for (Consumer<String> l : aoInvalidar) {
            try {
                l.accept(chave);
            } catch (Exception e) {
                log.warn("Falha ao notificar invalidação de {}: {}", chave, e.getMessage());
            }
        }
    }

    private void solicitarCarga() {
        try {
            JmsTemplate fila = new JmsTemplate(connectionFactory);
            fila.setPubSubDomain(false);
            fila.send(FILA_CREDENCIAIS_REQUEST, session -> session.createTextMessage("{}"));
            log.info("Carga de credenciais de painel solicitada");
        } catch (Exception e) {
            log.warn("Não foi possível solicitar a carga de credenciais: {}", e.getMessage());
        }
    }
}
