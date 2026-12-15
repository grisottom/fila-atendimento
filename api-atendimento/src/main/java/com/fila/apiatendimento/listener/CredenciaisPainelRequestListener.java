package com.fila.apiatendimento.listener;

import com.fila.apiatendimento.service.PainelCredencialService;
import jakarta.annotation.PostConstruct;
import jakarta.jms.ConnectionFactory;
import jakarta.jms.MessageListener;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jms.listener.DefaultMessageListenerContainer;
import org.springframework.stereotype.Component;

/**
 * Atende o pedido de carga da api-painel (na subida): republica no tópico
 * {@code painel-credencial} a credencial vigente de cada painel. Mesmo padrão do replay-request.
 */
@Component
public class CredenciaisPainelRequestListener {

    private static final Logger log = LoggerFactory.getLogger(CredenciaisPainelRequestListener.class);

    private final ConnectionFactory connectionFactory;
    private final PainelCredencialService credencialService;

    public CredenciaisPainelRequestListener(ConnectionFactory connectionFactory,
                                            PainelCredencialService credencialService) {
        this.connectionFactory = connectionFactory;
        this.credencialService = credencialService;
    }

    @PostConstruct
    public void iniciar() {
        DefaultMessageListenerContainer container = new DefaultMessageListenerContainer();
        container.setConnectionFactory(connectionFactory);
        container.setDestinationName(PainelCredencialService.FILA_CREDENCIAIS_REQUEST);
        container.setPubSubDomain(false);
        container.setMessageListener((MessageListener) message -> {
            try {
                credencialService.publicarVigentes();
            } catch (Exception e) {
                log.error("Erro ao processar {}: {}", PainelCredencialService.FILA_CREDENCIAIS_REQUEST, e.getMessage());
            }
        });
        container.afterPropertiesSet();
        container.start();
        log.info("CredenciaisPainelRequestListener iniciado na fila {}", PainelCredencialService.FILA_CREDENCIAIS_REQUEST);
    }
}
