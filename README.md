# quadra-7k3m

HTML, CSS e JavaScript puros, sem etapa de build. Os dados ficam só no aparelho de quem usa.

## Rodar

```
python -m http.server 5178 --bind 127.0.0.1
```

Abra `http://localhost:5178`. Use `http://localhost:5178/?pwa` para ligar também o modo offline.

## Testar

```
node --test
```

## Lançar uma atualização

1. Rode `node versao.js`. É isso que faz os celulares perceberem a versão nova; sem isso, o teste falha e nada é publicado.
2. Faça o commit e envie para `main`. A publicação é automática.

O endereço não deve mudar: os dados salvos em cada aparelho ficam ligados a ele.
