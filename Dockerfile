FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY . .
# 7860 = port bawaan Hugging Face Spaces. Hosting lain bisa menimpa lewat env PORT.
ENV NODE_ENV=production PORT=7860
EXPOSE 7860
USER node
CMD ["node", "server.js"]
