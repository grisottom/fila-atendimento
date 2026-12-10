package com.fila.apipainel.config;

import com.fila.apipainel.service.CredencialPainelRegistry;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimNames;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.web.SecurityFilterChain;

import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyFactory;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;

/**
 * Autenticação do painel por credencial de dispositivo (JWT RS256 emitido pela
 * api-atendimento). Não há mais login Keycloak aqui. O token vai no header
 * {@code Authorization: Bearer ...}; o parâmetro {@code ?access_token=} deixou de ser aceito
 * (a URL aparece em logs de acesso e o token vale meses).
 */
@Configuration
@EnableWebSecurity
public class SecurityConfig {

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http
            .csrf(csrf -> csrf.disable())
            .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                // scope "painel:read" -> autoridade SCOPE_painel:read (conversor padrão do Spring)
                .requestMatchers("/api/painel/sse/**").hasAuthority("SCOPE_painel:read")
                .anyRequest().denyAll()
            )
            .oauth2ResourceServer(oauth2 -> oauth2.jwt(jwt -> {}));
        return http.build();
    }

    @Bean
    public JwtDecoder jwtDecoder(@Value("${painel.credencial.public-key-file}") String publicKeyFile,
                                 @Value("${painel.credencial.issuer:fila-painel-emissor}") String issuer,
                                 CredencialPainelRegistry registry) throws Exception {
        if (publicKeyFile == null || publicKeyFile.isBlank()) {
            throw new IllegalStateException("painel.credencial.public-key-file não configurado");
        }
        String pem = Files.readString(Path.of(publicKeyFile));
        String base64 = pem.replaceAll("-----[A-Z ]+-----", "").replaceAll("\\s", "");
        RSAPublicKey key = (RSAPublicKey) KeyFactory.getInstance("RSA")
                .generatePublic(new X509EncodedKeySpec(Base64.getDecoder().decode(base64)));

        NimbusJwtDecoder decoder = NimbusJwtDecoder.withPublicKey(key).build();
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                new JwtTimestampValidator(),
                JwtValidators.createDefaultWithIssuer(issuer),
                jtiVigente(registry)));
        return decoder;
    }

    /** O jti do token precisa ser a credencial vigente do painel (claims agencia + painel). */
    private OAuth2TokenValidator<Jwt> jtiVigente(CredencialPainelRegistry registry) {
        return jwt -> {
            String agencia = jwt.getClaimAsString("agencia");
            Object painel = jwt.getClaims().get("painel");
            String jti = jwt.getClaimAsString(JwtClaimNames.JTI);
            if (agencia != null && painel instanceof Number n && registry.vigente(agencia, n.intValue(), jti)) {
                return OAuth2TokenValidatorResult.success();
            }
            return OAuth2TokenValidatorResult.failure(
                    new OAuth2Error("invalid_token", "Credencial do painel inválida, substituída ou revogada", null));
        };
    }
}
