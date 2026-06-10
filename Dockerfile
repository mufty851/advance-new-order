FROM node:18-slim

WORKDIR /app

RUN apt-get update && apt-get install -y python3 make g++ && apt-get clean

COPY package*.json ./
RUN npm install

COPY client/package*.json ./client/
RUN cd client && npm install

COPY . .

RUN cd client && npm run build

RUN mkdir -p /app/data

EXPOSE 3002

CMD ["npm", "run", "server"]
